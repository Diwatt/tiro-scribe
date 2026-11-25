import { v4 as uuidv4 } from 'uuid';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/StepKey';
import { SpeechTurn } from '@/Entity/Transcription';
import { PipelineException } from '@/Exception';
import type { AsrEngine, AsrTranscription } from '@/InferenceModel/Asr';
import { AsrTranscriptionOptions, Whisper } from '@/InferenceModel/Asr';
import { AsrDecodeJournal } from '../AsrDecodeJournal';
import { AsrWindowDecodeReport } from '../AsrWindowDecodeReport';
import { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import type { ReservedModels } from '../ModelLoading/ReservedModels';
import { RecordingReaderCache } from '../Recording/RecordingReaderCache';
import type { RecordingSampleReader } from '../Recording/RecordingSampleReader';
import type { Step } from './Step';

/**
 * AsrStep - the per-window ASR pass: ONE window per unit (the budget consults
 * the device between windows), over the recording reader held open across the
 * consecutive units of a pass (RecordingReaderCache, tied to ONE
 * encounter). The carry cursor follows the sequential reads, so a pass
 * decrypts its recording once and the worker releases it when the pass stops
 * or finishes. The engine is reserved from the budget (loaded once, kept across
 * slots) and never created nor disposed here. The turns of a window are
 * persisted per window through the encounter aggregate; the worker
 * checkpoints the cursor after the unit, and a replay replaces the turns of a
 * window by range, so a crash never duplicates a result.
 */
export class AsrStep implements Step {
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
    public readonly needs: StepNeeds = new StepNeeds({
        capability: Whisper.CAPABILITY,
        estimatedRamBytes: AsrStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly heldReader: RecordingReaderCache,
        private readonly asrWindowRepository: AsrWindowRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly decodeJournal: AsrDecodeJournal,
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
        const engine = models.get<AsrEngine>(Whisper.CAPABILITY);
        const language = encounter.getLanguageTag() ?? Encounter.DEFAULT_LANGUAGE_TAG;
        const window = await this.asrWindowRepository.findAtIndex(encounterId, cursor);
        if (window == null) {
            return cursor; // nothing left beyond the cursor: the unit is done
        }

        const startSample = Math.round(AudioFormat.getNbSamplesOf(window.getStartMs()));
        const reader = await this.heldReader.getReaderFor(encounterId, this.getEncryptedPathOf(encounter), startSample);
        await this.transcribeWindow(encounter, engine, language, reader, window, startSample);

        return window.getWindowIndex() + 1;
    }

    /** The recording reader held open across units: the worker releases it
     * when the pass stops or finishes. */
    public async releaseResources(): Promise<void> {
        await this.heldReader.release();
    }

    /** The transcription row holds every turn of every window: an invalidation
     * replay starts from an empty row, so stale turns of dropped windows never
     * survive a model change. The reader is released first: the replayed
     * windows restart from the beginning of the recording. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.releaseResources();
        await this.encounterRepository.deleteTranscriptionOf(encounterId);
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

    private async transcribeWindow(
        encounter: Encounter,
        engine: AsrEngine,
        language: string,
        reader: RecordingSampleReader,
        window: AsrWindow,
        startSample: number,
    ): Promise<void> {
        const startedAt = Date.now();
        const endSample = Math.round(AudioFormat.getNbSamplesOf(window.getEndMs()));
        const samples = await reader.read(startSample, endSample);
        const transcription = await engine.transcribe(samples, new AsrTranscriptionOptions(language));
        const turns = this.buildWindowTurns(window, transcription);
        const profile = engine.getProfile();
        const identity = profile.identity;
        await this.encounterRepository.replaceWindowTurns(
            encounter,
            identity.name,
            identity.version,
            window.getWindowIndex(),
            turns,
        );
        this.decodeJournal.record(
            new AsrWindowDecodeReport(
                encounter.getUuid(),
                window.getWindowIndex(),
                transcription.report.nbDecodeSteps,
                transcription.report.nbGeneratedTokens,
                transcription.report.nbSpecialTokens,
                transcription.report.isTruncated,
                transcription.report.nbLoopBreaks,
                transcription.report.loopBreakMs,
                transcription.report.encodeMs,
                transcription.report.decodeMs,
                transcription.report.wallMs,
                profile.runtimeThreadCount,
                identity.name,
            ),
        );

        this.logger.debug('[AsrStep] window transcribed', {
            encounterUuid: encounter.getUuid(),
            windowIndex: window.getWindowIndex(),
            nbTurns: turns.length,
            transcribeMs: Date.now() - startedAt,
        });
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The asr step found no encounter ${encounterId}`);
        }

        return encounter;
    }

    private getEncryptedPathOf(encounter: Encounter): string {
        const encryptedPath = encounter.getEncryptedAudioPaths()[0];
        if (encryptedPath == null || encryptedPath === '') {
            throw new PipelineException(`The encounter ${encounter.getUuid()} carries no encrypted audio path`);
        }

        return encryptedPath;
    }
}

Container.register(
    AsrStep,
    () =>
        new AsrStep(
            Container.get(RecordingReaderCache),
            Container.get(AsrWindowRepository),
            Container.get(EncounterRepository),
            Container.get(AsrDecodeJournal),
            Container.get(AppLogger),
        ),
);
