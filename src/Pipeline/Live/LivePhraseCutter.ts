import type { LivePcmChunk } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { AsrEngineProfile, AsrEngineSetting } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { EventLoop } from '@/Core/EventLoop';
import { LiveRecordingCutter } from '../Cut/LiveRecordingCutter';
import { AudioCutterPolicy } from '../Cut/Value/AudioCutterPolicy';
import { AudioCutterTuning } from '../Cut/Value/AudioCutterTuning';
import type { CutPhrase } from '../Cut/Value/CutPhrase';
import { ModelCache } from '../ModelLoading/ModelCache';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import { VadStep } from '../Step/VadStep';
import { StepDemand } from '../Throttle/Value/StepDemand';
import { ErrorMessage } from '@/Exception';

/**
 * LivePhraseCutter - the vad pass running during the capture: it consumes the plaintext
 * lots the live pcm pump hands over through the exact offline cutting stack and
 * persists the phrase card as it closes, so the offline pass has nothing left to do
 * on a clean recording. The cursor never passes the first gap: a missed range is the
 * offline replay's job, without any duplicated phrase. The per-frame speech
 * probabilities stay in memory (the batch vad pass owns the persisted track the
 * diarization reuses). A failure here never touches the recording - the pass falls
 * back silently and the offline pass covers the stream.
 */
export class LivePhraseCutter {
    /** The reservation owner of the live capture: from prepare() to the final
     * release, no worker job end can evict the vad model mid-recording. */
    public static readonly RESERVATION_OWNER = 'live-vad';

    public static readonly VAD_REQUIREMENTS: StepDemand = new StepDemand({
        capabilities: [Vad.CAPABILITY],
        estimatedRamBytes: VadStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    private isLive = false;
    private cutter: LiveRecordingCutter | null = null;
    private reservedModels: ReservedModelCollection | null = null;
    private encounterId: string | null = null;
    private firstGapStartMs: number | null = null;
    private lastCursorMs = 0;

    public constructor(
        private readonly modelCache: ModelCache,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly asrEngineSetting: AsrEngineSetting,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    public isLivePassRunning(): boolean {
        return this.isLive;
    }

    /** Prepares the vad model and the cutting stack before the capture opens so
     * the very first lot lands in the cutting stack. A failure falls back
     * silently - the recording is never touched. */
    public async prepare(): Promise<void> {
        if (this.cutter !== null) {
            return;
        }
        try {
            await this.modelCache.load(LivePhraseCutter.VAD_REQUIREMENTS, null);
            this.reservedModels = this.modelCache.reserve(LivePhraseCutter.RESERVATION_OWNER, [Vad.CAPABILITY]);
            const vad = this.reservedModels.get<Vad>(Vad.CAPABILITY);
            this.cutter = LiveRecordingCutter.open(vad, this.sampleConverter, this.createCutterPolicy());
        } catch (error: unknown) {
            this.logger.debug('[LivePhraseCutter] live vad unavailable, the offline pass covers the recording', {
                message: ErrorMessage.describe(error),
            });
            await this.releaseResources();
        }
    }

    /** Starts consuming the lots the pump hands over; a clean recording leaves
     * no work to the offline pass. */
    public async startFor(encounter: Encounter): Promise<void> {
        if (this.isLive) {
            this.logger.debug('[LivePhraseCutter] live vad already runs for the current capture');

            return;
        }
        await this.prepare();
        if (this.cutter === null) {
            return;
        }
        this.encounterId = encounter.getUuid();
        this.firstGapStartMs = null;
        this.lastCursorMs = 0;
        this.isLive = true;
        this.logger.debug('[LivePhraseCutter] live vad started', { encounterUuid: this.encounterId });
    }

    /** Handles one lot the pump pulled: the vad always runs first, so a speech
     * pass that lags or fails never delays the phrase card. */
    public async consume(chunk: LivePcmChunk): Promise<void> {
        const cutter = this.cutter;
        const encounterId = this.encounterId;
        if (!this.isLive || cutter === null || encounterId === null) {
            return;
        }
        if (chunk.kind === 'gap') {
            await this.consumeGapChunk(cutter, encounterId, chunk.startSample ?? 0, chunk.nbSamples ?? 0);

            return;
        }
        if (chunk.kind === 'samples') {
            await this.consumeDataChunk(cutter, encounterId, chunk.data ?? new Uint8Array(0));
        }
    }

    /** The capture stopped: the open phrase is flushed and the final cursor lands
     * on the covered audio, so a clean recording leaves no work to the offline
     * pass. */
    public async finish(): Promise<void> {
        const encounterId = this.encounterId;
        const cutter = this.cutter;
        if (encounterId === null || cutter === null) {
            return;
        }
        this.isLive = false;
        const tail = cutter.flushOpenPhrase();
        if (tail !== null) {
            await this.persistPhrase(encounterId, tail);
        }
        await this.updateCursor(encounterId);
        await this.releaseResources();
        this.logger.debug('[LivePhraseCutter] live vad finished', {
            encounterUuid: encounterId,
            coveredMs: this.lastCursorMs,
        });
    }

    private async consumeGapChunk(
        cutter: LiveRecordingCutter,
        encounterId: string,
        startSample: number,
        nbSamples: number,
    ): Promise<void> {
        this.trackGap(startSample);
        cutter.coverGap(nbSamples);
        await this.updateCursor(encounterId);
    }

    private async consumeDataChunk(cutter: LiveRecordingCutter, encounterId: string, data: Uint8Array): Promise<void> {
        const phrases = await cutter.cutBytes(data);

        for (const phrase of phrases) {
            await this.persistPhrase(encounterId, phrase);
        }

        if (phrases.length > 0) {
            await this.updateCursor(encounterId);
        }

        await EventLoop.yield();
    }

    private trackGap(startSample: number): void {
        if (this.firstGapStartMs === null) {
            this.firstGapStartMs = AudioFormat.getDurationMs(startSample);
        }
    }

    /** The published cursor never passes the first gap: everything beyond it
     * belongs to the offline replay. */
    private async updateCursor(encounterId: string): Promise<void> {
        const coveredMs = this.cutter?.getCoveredMs() ?? 0;
        const cursorMs = this.firstGapStartMs === null ? coveredMs : Math.min(coveredMs, this.firstGapStartMs);
        if (cursorMs <= this.lastCursorMs) {
            return;
        }
        this.lastCursorMs = cursorMs;
        await this.encounterRepository.updateLiveVadCoveredMsById(encounterId, cursorMs);
    }

    private async persistPhrase(encounterId: string, phrase: CutPhrase): Promise<void> {
        await this.spokenPhraseRepository.replacePhrasesStartingBetween(encounterId, phrase.startMs, phrase.endMs, [
            SpokenPhrase.create(encounterId, phrase.startMs, phrase.endMs, VadStep.MODEL_VERSION),
        ]);
    }

    private createCutterPolicy(): AudioCutterPolicy {
        const profile = AsrEngineProfile.getProfile(this.asrEngineSetting.getKind());

        return AudioCutterPolicy.createForAsr(
            profile.maxRunMs,
            new AudioCutterTuning(profile.energySearchMs, profile.microPauseMinFrames, profile.tailPaddingMs),
        );
    }

    private async releaseResources(): Promise<void> {
        this.isLive = false;
        this.modelCache.releaseReservations(LivePhraseCutter.RESERVATION_OWNER);
        this.cutter = null;
        this.reservedModels = null;
        this.encounterId = null;
    }
}

Container.register(
    LivePhraseCutter,
    () =>
        new LivePhraseCutter(
            Container.get(ModelCache),
            Container.get(PcmSampleConverter),
            Container.get(AsrEngineSetting),
            Container.get(SpokenPhraseRepository),
            Container.get(EncounterRepository),
            Container.get(AppLogger),
        ),
);
