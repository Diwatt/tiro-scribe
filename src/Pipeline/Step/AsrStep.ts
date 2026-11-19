import { v4 as uuidv4 } from 'uuid';
import type { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import type { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { PipelineException } from '@/Exception';
import { StepKey } from '@/Entity/StepKey';
import { SpeechTurn, Transcription } from '@/Entity/Transcription';
import type { AsrEngine, AsrEngineIdentity, AsrTranscription } from '@/InferenceModel/Asr';
import { AsrTranscribeOptions } from '@/InferenceModel/Asr';
import type { PcmSampleConverter } from '@/Math';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { RecordingSampleReader } from '../RecordingSampleReader';
import type { ReservedModels } from '../ComputeBudget/ReservedModels';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import type { Step } from './Step';

/**
 * AsrStep - the per-window ASR pass: ONE window per unit (the budget consults
 * the device between windows), over a recording reader held open across the
 * consecutive units of a pass. The reader belongs to ONE encounter: another
 * encounter's unit closes it and the next unit re-opens its own recording,
 * from the beginning. The carry cursor follows the sequential reads, so a
 * pass decrypts its recording once and the worker releases it when the pass
 * stops or drains. The engine is reserved from the budget (loaded once, kept
 * across slots) and never created nor disposed here. The turns of a window are
 * persisted per window; the worker checkpoints the cursor after the unit, and
 * a replay replaces the turns of a window by range, so a crash never
 * duplicates a result.
 */
export class AsrStep implements Step {
    public static readonly MODEL_ID = 'asr-whisper-large-v3-turbo-int8';
    /** The artifact identity the dev wiring declares: the queue items'
     * invalidation key. The engine instance reports the same at runtime and it
     * is what the transcription row carries. */
    public static readonly MODEL_VERSION = 'whisper-large-v3-turbo-int8@8da8w-v2';
    /** [TO BE CALIBRATED ON DEVICE] quantized encoder plus decoder plus mel buffers. */
    public static readonly ESTIMATED_RAM_BYTES = 1_600_000_000;

    public readonly key = StepKey.Asr;
    public readonly dependsOn: readonly StepKey[] = [StepKey.Windowing];
    public readonly cursorUnit = CursorUnit.WindowIndex;
    public readonly modelVersion = AsrStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = true;
    public readonly needs: StepNeeds = new StepNeeds({ modelId: AsrStep.MODEL_ID, estimatedRamBytes: AsrStep.ESTIMATED_RAM_BYTES, canUseAccelerator: false });

    private reader: RecordingSampleReader | null = null;
    private readerEncounterId: string | null = null;

    public constructor(
        private readonly sampleConverter: PcmSampleConverter,
        private readonly asrWindowRepository: AsrWindowRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.encounterRepository.existsTranscriptionOf(encounterId);
    }

    public async isUnitReady(encounterId: string, cursor: number): Promise<boolean> {
        return this.asrWindowRepository.existsAtIndex(encounterId, cursor);
    }

    public async runUnit(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything: the unit persists nothing
        }
        const encounter = await this.requireEncounter(encounterId);
        const engine = models.get<AsrEngine>(AsrStep.MODEL_ID);
        const language = encounter.getLanguageTag() ?? Encounter.DEFAULT_LANGUAGE_TAG;
        const windows = await this.asrWindowRepository.findByEncounter(encounterId);
        const window = windows[cursor];
        if (window == null) {
            return cursor; // nothing left beyond the cursor: the unit is done
        }

        const startSample = Math.round(AudioFormat.getNbSamplesOf(window.getStartMs()));
        await this.rewindReaderIfBehind(encounterId, startSample);
        const reader = await this.getOpenReader(encounterId, encounter);
        await this.transcribeWindow(encounter, engine, language, reader, window, startSample);

        return window.getWindowIndex() + 1;
    }

    /** The recording reader held open across units: the worker releases it
     * when the pass stops or drains. */
    public async releaseResources(): Promise<void> {
        if (this.reader == null) {
            return;
        }
        const reader = this.reader;
        this.reader = null;
        this.readerEncounterId = null;
        await reader.close();
    }

    /** The transcription row holds every turn of every window: an invalidation
     * replay starts from an empty row, so stale turns of dropped windows never
     * survive a model change. The reader is released first: the replayed
     * windows restart from the beginning of the recording. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.releaseResources();
        await this.asrWindowRepository.getEntityManager().nativeDelete(Transcription, { encounterId });
    }

    private buildWindowTurns(window: AsrWindow, transcription: AsrTranscription): SpeechTurn[] {
        return transcription.segments.map(
            (segment) =>
                new SpeechTurn(
                    uuidv4(),
                    window.getStartMs() + segment.startMs,
                    window.getStartMs() + segment.endMs,
                    segment.text,
                    SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
                    segment.confidence,
                    transcription.languageTag,
                    null,
                    window.getWindowIndex(),
                ),
        );
    }

    /** The window checkpoint: only the step's output. The worker checkpoints
     * the cursor on the queue item after the slot; a replay replaces the turns
     * of a window by range, never duplicating. */
    private async checkpointWindow(
        encounter: Encounter,
        identity: AsrEngineIdentity,
        turns: SpeechTurn[],
        window: AsrWindow,
    ): Promise<void> {
        const existing = await this.encounterRepository.findTranscriptionOf(encounter);
        const row =
            existing ??
            new Transcription({
                encounterId: encounter.getUuid(),
                modelName: identity.name,
                modelVersion: identity.version,
                speechTurns: [],
            });
        row.setModelName(identity.name);
        row.setModelVersion(identity.version);
        row.replaceWindowTurns(window.getWindowIndex(), turns);

        const em = this.asrWindowRepository.getEntityManager();
        em.persist(row);
        await em.flush();
    }

    private async transcribeWindow(
        encounter: Encounter,
        engine: AsrEngine,
        language: string,
        reader: RecordingSampleReader,
        window: AsrWindow,
        startSample: number,
    ): Promise<void> {
        const startedAt = Date.now();
        const transcription = await this.transcribeWindowAudio(engine, language, reader, window, startSample);
        const turns = this.buildWindowTurns(window, transcription);
        await this.checkpointWindow(encounter, engine.getProfile().identity, turns, window);

        this.logger.debug('[AsrStep] window transcribed', {
            encounterUuid: encounter.getUuid(),
            windowIndex: window.getWindowIndex(),
            nbTurns: turns.length,
            transcribeMs: Date.now() - startedAt,
        });
    }

    private async transcribeWindowAudio(
        engine: AsrEngine,
        language: string,
        reader: RecordingSampleReader,
        window: AsrWindow,
        startSample: number,
    ): Promise<AsrTranscription> {
        const endSample = Math.round(AudioFormat.getNbSamplesOf(window.getEndMs()));
        const samples = await reader.read(startSample, endSample);

        return engine.transcribe(samples, new AsrTranscribeOptions(language));
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The asr step found no encounter ${encounterId}`);
        }

        return encounter;
    }

    /** A retry of an already-read window rewinds, another encounter's unit
     * cross-reads: both close the held reader, the next open restarts the
     * recording from its beginning (the reader is strictly sequential). */
    private async rewindReaderIfBehind(encounterId: string, startSample: number): Promise<void> {
        const isAnotherEncounter = this.reader != null && this.readerEncounterId !== encounterId;
        const isBehind = this.reader != null && this.reader.getConsumedStartSample() > startSample;
        if (isAnotherEncounter || isBehind) {
            await this.releaseResources();
        }
    }

    private async getOpenReader(encounterId: string, encounter: Encounter): Promise<RecordingSampleReader> {
        if (this.reader == null) {
            this.reader = await RecordingSampleReader.open(this.getEncryptedPathOf(encounter), this.sampleConverter);
            this.readerEncounterId = encounterId;
        }

        return this.reader;
    }

    private getEncryptedPathOf(encounter: Encounter): string {
        const encryptedPath = encounter.getEncryptedAudioPaths()[0];
        if (encryptedPath == null || encryptedPath === '') {
            throw new PipelineException(`The encounter ${encounter.getUuid()} carries no encrypted audio path`);
        }

        return encryptedPath;
    }
}
