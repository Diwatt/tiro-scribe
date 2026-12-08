import { type LivePcmStreamReader, SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { WhisperTranscriber } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { EventLoop } from '@/Util/EventLoop';
import type { Clock } from '../Clock';
import { LiveRecordingCutter } from '../Cut/LiveRecordingCutter';
import { AudioCutterPolicy } from '../Cut/Value/AudioCutterPolicy';
import type { CutPhrase } from '../Cut/Value/CutPhrase';
import { ModelCache } from '../ModelLoading/ModelCache';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import { VadStep } from '../Step/VadStep';
import { SystemClock } from '../SystemClock';
import { StepRequirements } from '../Throttle/Value/StepRequirements';

/** What the pull loop does after one chunk: keep pulling, or leave the loop. */
enum LivePullResult {
    Stop = 'stop',
    Continue = 'continue',
}

/**
 * LiveVadPass - the vad pass running during the capture: it pulls the plaintext
 * lots of the live pcm absorber through the exact offline cutting stack and
 * persists the phrase card as it closes, so the offline pass has nothing left
 * to do on a clean recording. The cursor it publishes never passes the first
 * gap: a missed range (lagging consumer, model hiccup) is the offline replay's
 * job, from the encrypted recording, without any duplicated phrase. A failure
 * here never touches the recording - the pass falls back silently and the
 * offline pass covers the whole stream.
 */
export class LiveVadPass {
    /** The reservation owner of the live capture: from prepare() to the final
     * release, no worker job end can evict the vad model mid-recording. */
    public static readonly RESERVATION_OWNER = 'live-vad';

    public static readonly VAD_REQUIREMENTS: StepRequirements = new StepRequirements({
        capabilities: [Vad.CAPABILITY],
        estimatedRamBytes: VadStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    private static readonly IDLE_PULL_DELAY_MS = 100;

    private static readonly FINAL_PULL_TIMEOUT_MS = 2_000;

    private isLive = false;
    private loopPromise: Promise<void> | null = null;
    private reader: LivePcmStreamReader | null = null;
    private cutter: LiveRecordingCutter | null = null;
    private reservedModels: ReservedModels | null = null;
    private encounterId: string | null = null;
    private firstGapStartMs: number | null = null;
    private lastCursorMs = 0;

    public constructor(
        private readonly modelCache: ModelCache,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly cutterPolicy: AudioCutterPolicy,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
    ) {}

    public isLivePassRunning(): boolean {
        return this.isLive;
    }

    /** Prepares the vad model, the cutting stack and the native pull reader
     * before the capture opens so the very first capture sample lands in the
     * queue. A failure falls back silently - the recording is never touched. */
    public async prepare(): Promise<void> {
        if (this.reader !== null) {
            return;
        }
        try {
            await this.modelCache.load(LiveVadPass.VAD_REQUIREMENTS, null);
            this.reservedModels = this.modelCache.reserve(LiveVadPass.RESERVATION_OWNER, [Vad.CAPABILITY]);
            const vad = this.reservedModels.get<Vad>(Vad.CAPABILITY);
            this.cutter = LiveRecordingCutter.open(vad, this.sampleConverter, this.cutterPolicy);
            this.reader = await SecureRecorder.openLivePcmStream();
        } catch (error: unknown) {
            this.logger.debug('[LiveVadPass] live vad unavailable, the offline pass covers the recording', {
                message: error instanceof Error ? error.message : String(error),
            });
            await this.releaseResources();
        }
    }

    /** Starts the pull loop on the prepared stream; a clean recording leaves no
     * work to the offline pass. */
    public async startFor(encounter: Encounter): Promise<void> {
        if (this.isLive) {
            this.logger.debug('[LiveVadPass] live vad already runs for the current capture');

            return;
        }
        await this.prepare();
        if (this.reader === null || this.cutter === null) {
            return;
        }
        this.encounterId = encounter.getUuid();
        this.firstGapStartMs = null;
        this.lastCursorMs = 0;
        this.isLive = true;
        this.loopPromise = this.runLoop();
        this.logger.debug('[LiveVadPass] live vad started', { encounterUuid: this.encounterId });
    }

    /** The capture stopped: the native absorber ended, the loop reads its
     * queued lots through then exits on its own; the timeout only bounds a
     * never-ending pull. The open phrase is flushed and the final cursor lands
     * on the covered audio, so a clean recording leaves no work to the offline
     * pass. */
    public async finish(): Promise<void> {
        const encounterId = this.encounterId;
        const cutter = this.cutter;
        if (encounterId === null || cutter === null) {
            return;
        }
        await Promise.race([
            this.loopPromise ?? Promise.resolve(),
            this.clock.sleep(LiveVadPass.FINAL_PULL_TIMEOUT_MS),
        ]);
        this.isLive = false;
        const tail = cutter.flushOpenPhrase();
        if (tail !== null) {
            await this.persistPhrase(encounterId, tail);
        }
        await this.updateCursor(encounterId);
        await this.releaseResources();
        this.logger.debug('[LiveVadPass] live vad finished', {
            encounterUuid: encounterId,
            coveredMs: this.lastCursorMs,
        });
    }

    private async runLoop(): Promise<void> {
        try {
            while (this.isLive) {
                const pullResult = await this.pullChunk();
                if (pullResult === LivePullResult.Stop) {
                    return;
                }
            }
        } catch (error: unknown) {
            this.logStopOnError(error);
        } finally {
            this.isLive = false;
        }
    }

    /** Pulls and handles one chunk; answers whether the loop keeps running. */
    private async pullChunk(): Promise<LivePullResult> {
        const reader = this.reader;
        const cutter = this.cutter;
        const encounterId = this.encounterId;

        if (reader === null || cutter === null || encounterId === null) {
            return LivePullResult.Stop;
        }

        const chunk = await reader.readNext();

        if (chunk.kind === 'ended') {
            return LivePullResult.Stop;
        }

        if (chunk.kind === 'idle') {
            await this.clock.sleep(LiveVadPass.IDLE_PULL_DELAY_MS);

            return LivePullResult.Continue;
        }

        if (chunk.kind === 'gap') {
            await this.consumeGapChunk(cutter, encounterId, chunk.startSample ?? 0, chunk.nbSamples ?? 0);

            return LivePullResult.Continue;
        }

        await this.consumeDataChunk(cutter, encounterId, chunk.data ?? new Uint8Array(0));

        return LivePullResult.Continue;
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

    private async consumeDataChunk(
        cutter: LiveRecordingCutter,
        encounterId: string,
        data: Uint8Array,
    ): Promise<void> {
        const phrases = await cutter.cutBytes(data);

        for (const phrase of phrases) {
            await this.persistPhrase(encounterId, phrase);
        }

        if (phrases.length > 0) {
            await this.updateCursor(encounterId);
        }

        await EventLoop.yield();
    }

    private logStopOnError(error: unknown): void {
        this.logger.error('[LiveVadPass] live vad stopped on error', {
            encounterUuid: this.encounterId,
            message: error instanceof Error ? error.message : String(error),
        });
    }

    private trackGap(startSample: number): void {
        if (this.firstGapStartMs === null) {
            this.firstGapStartMs = AudioFormat.getDurationMsOf(startSample);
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

    private async releaseResources(): Promise<void> {
        this.isLive = false;
        this.modelCache.releaseReservations(LiveVadPass.RESERVATION_OWNER);
        if (this.reader !== null) {
            try {
                await this.reader.close();
            } catch {
                // the consumer already abandoned the stream
            }
            this.reader = null;
        }
        this.cutter = null;
        this.reservedModels = null;
        this.encounterId = null;
        this.loopPromise = null;
    }
}

Container.register(
    LiveVadPass,
    () =>
        new LiveVadPass(
            Container.get(ModelCache),
            Container.get(PcmSampleConverter),
            AudioCutterPolicy.createForAsr(WhisperTranscriber.SEGMENT_MS),
            Container.get(SpokenPhraseRepository),
            Container.get(EncounterRepository),
            Container.get(SystemClock),
            Container.get(AppLogger),
        ),
);
