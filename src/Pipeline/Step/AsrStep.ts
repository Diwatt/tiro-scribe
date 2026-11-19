import { v4 as uuidv4 } from 'uuid';
import type { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import type { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { StepKey } from '@/Entity/StepKey';
import { SpeechTurn, Transcription } from '@/Entity/Transcription';
import type { AsrEngine, AsrEngineIdentity, AsrTranscription } from '@/InferenceModel/Asr';
import { AsrTranscribeOptions } from '@/InferenceModel/Asr';
import type { PcmSampleConverter } from '@/Math';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { RecordingSampleReader } from '../RecordingSampleReader';
import type { ThrottleStopToken } from '../ComputeBudget/ThrottleStopToken';
import type { AsrEngineFactory } from './AsrEngineFactory';
import type { Step } from './Step';
import { StepResult } from './StepResult';

/**
 * AsrStep - the per-window ASR pass: one engine session (created, initialized,
 * disposed here) transcribes every planned window from the resume cursor. The
 * recording is opened ONCE per session and consumed sequentially — a resume
 * makes a single pass to reach the cursor, never one read per window — and the
 * speechTurns of a window plus the advanced cursor are persisted in one Unit of
 * Work, so a crash either keeps both or neither.
 */
export class AsrStep implements Step {
    public readonly key = StepKey.Asr;
    public readonly dependsOn: readonly StepKey[] = [StepKey.Windowing];
    public readonly cursorUnit = CursorUnit.WindowIndex;
    /** The artifact identity the engine factory declares: the queue items'
     * invalidation key. The engine instance reports the same at runtime and it
     * is what the transcription row carries. */
    public readonly modelVersion: string;
    public readonly isCoveredByExistingTranscription = true;

    public constructor(
        private readonly engineFactory: AsrEngineFactory,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly asrWindowRepository: AsrWindowRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {
        this.modelVersion = engineFactory.getModelIdentity().getStamp();
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.encounterRepository.existsTranscriptionOf(encounterId);
    }

    public async isUnitReady(encounterId: string, fromOffset: number): Promise<boolean> {
        return this.asrWindowRepository.existsAtIndex(encounterId, fromOffset);
    }

    public async run(
        encounter: Encounter,
        queueItem: QueueItem,
        fromOffset: number,
        stopToken: ThrottleStopToken,
    ): Promise<StepResult> {
        const windows = await this.asrWindowRepository.findByEncounter(encounter.getUuid());
        const remaining = windows.slice(fromOffset);
        if (remaining.length === 0) {
            return StepResult.create(fromOffset, true);
        }

        const engine = await this.engineFactory.create();
        await engine.initialize();
        const language = encounter.getLanguageTag() ?? Encounter.DEFAULT_LANGUAGE_TAG;

        const reader = await RecordingSampleReader.open(queueItem.getEncryptedAudioPath(), this.sampleConverter);
        try {
            let newOffset = fromOffset;
            let isComplete = true;

            for (const window of remaining) {
                if (stopToken.isStopRequested()) {
                    isComplete = false; // stopped between windows: the cursor stays at the finished one
                    break;
                }
                await this.transcribeWindow(encounter, queueItem, engine, language, reader, window, windows.length);
                newOffset = window.getWindowIndex() + 1;
            }

            return StepResult.create(newOffset, isComplete);
        } finally {
            await reader.close();
            await engine.dispose();
        }
    }

    /** The transcription row holds every turn of every window: an invalidation
     * replay starts from an empty row, so stale turns of dropped windows never
     * survive a model change. */
    public async clearOutput(encounterId: string): Promise<void> {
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

    /** The window checkpoint: the turns and the advanced cursor land in one
     * Unit of Work, so a crash either keeps both or neither. */
    private async checkpointWindow(
        encounter: Encounter,
        queueItem: QueueItem,
        identity: AsrEngineIdentity,
        turns: SpeechTurn[],
        window: AsrWindow,
        nbWindows: number,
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
        queueItem.setProcessingOffset(window.getWindowIndex() + 1);
        queueItem.setModelVersion(this.modelVersion);
        queueItem.setProgressPercent(Math.round(((window.getWindowIndex() + 1) / nbWindows) * 100));
        await em.flush();
    }

    private async transcribeWindow(
        encounter: Encounter,
        queueItem: QueueItem,
        engine: AsrEngine,
        language: string,
        reader: RecordingSampleReader,
        window: AsrWindow,
        nbWindows: number,
    ): Promise<void> {
        const startedAt = Date.now();
        const transcription = await this.transcribeWindowAudio(engine, language, reader, window);
        const turns = this.buildWindowTurns(window, transcription);
        await this.checkpointWindow(encounter, queueItem, engine.getProfile().identity, turns, window, nbWindows);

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
    ): Promise<AsrTranscription> {
        const startSample = Math.round(AudioFormat.nbSamplesOf(window.getStartMs()));
        const endSample = Math.round(AudioFormat.nbSamplesOf(window.getEndMs()));
        const samples = await reader.read(startSample, endSample);

        return engine.transcribe(samples, new AsrTranscribeOptions(language));
    }
}
