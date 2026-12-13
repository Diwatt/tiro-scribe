import { v4 as uuidv4 } from 'uuid';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { AsrSegment } from '@/Entity/AsrSegment';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/StepKey';
import { PipelineException } from '@/Exception';
import type { AsrEngine, AsrTranscription } from '@/InferenceModel/Asr';
import { AsrTranscriptionOptions, Whisper } from '@/InferenceModel/Asr';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { AsrDecodeJournal } from '../AsrDecodeJournal';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import { RecordingReaderCache } from '../Recording/RecordingReaderCache';
import type { RecordingSampleReader } from '../Recording/RecordingSampleReader';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepRequirements } from '../Throttle/Value/StepRequirements';
import { AsrSegmentDecodeReport } from '../Value/AsrSegmentDecodeReport';
import { AsrInputNormalizer } from './AsrInputNormalizer';
import type { Step } from './Step';

/**
 * AsrStep - the per-segment ASR pass: ONE segment per job (the throttle consults
 * the device between segments), over the recording reader held open across the
 * consecutive jobs of a pass (RecordingReaderCache, tied to ONE
 * encounter). The carry cursor follows the sequential reads, so a pass
 * decrypts its recording once and the worker releases it when the pass stops
 * or finishes. The engine is reserved from the throttle (loaded once, kept across
 * slots) and never created nor disposed here. The turns of a segment are
 * persisted per segment through the encounter aggregate; the worker
 * checkpoints the cursor after the job, and a replay replaces the turns of a
 * segment by range, so a crash never duplicates a result.
 */
export class AsrStep implements Step {
    /** The artifact identity the dev wiring declares: the queue items'
     * invalidation key. The engine instance reports the same at runtime and it
     * is what the transcription row carries. */
    public static readonly MODEL_VERSION = 'whisper-large-v3-turbo-int8@8da8w-v2';
    /** [TO BE CALIBRATED ON DEVICE] quantized encoder plus decoder plus mel buffers. */
    public static readonly ESTIMATED_RAM_BYTES = 1_600_000_000;

    public readonly key = StepKey.Asr;
    public readonly dependsOn: readonly StepKey[] = [StepKey.Segmenting];
    public readonly cursorUnit = CursorUnit.SegmentIndex;
    public readonly modelVersion = AsrStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = true;
    public readonly supersededVersions: readonly string[] = [];
    public readonly requirements: StepRequirements = new StepRequirements({
        capabilities: [Whisper.CAPABILITY],
        estimatedRamBytes: AsrStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly heldReader: RecordingReaderCache,
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly decodeJournal: AsrDecodeJournal,
        private readonly inputNormalizer: AsrInputNormalizer,
        private readonly logger: AppLogger,
    ) {}

    public isEnabledFor(): boolean {
        return true;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.encounterRepository.existsTranscription(encounterId);
    }

    public async getPersistedCursorOf(_encounter: Encounter): Promise<number> {
        return 0;
    }

    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        return this.asrSegmentRepository.existsAtIndex(encounterId, cursor);
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything: the job persists nothing
        }
        const encounter = await this.requireEncounter(encounterId);
        const engine = models.get<AsrEngine>(Whisper.CAPABILITY);
        const language = encounter.getLanguageTag() ?? Encounter.DEFAULT_LANGUAGE_TAG;
        const segment = await this.asrSegmentRepository.findAtIndex(encounterId, cursor);
        if (segment == null) {
            return cursor; // nothing left beyond the cursor: the job is done
        }

        const startSample = Math.round(AudioFormat.getNbSamplesOf(segment.getStartMs()));
        const reader = await this.heldReader.getReaderFor(encounterId, this.getEncryptedPathOf(encounter), startSample);
        await this.transcribeSegment(encounter, engine, language, reader, segment, startSample);

        return segment.getSegmentIndex() + 1;
    }

    /** The recording reader held open across jobs: the worker releases it
     * when the pass stops or finishes. */
    public async releaseResources(): Promise<void> {
        await this.heldReader.release();
    }

    /** The transcription row holds every turn of every segment: an invalidation
     * replay starts from an empty row, so stale turns of dropped segments never
     * survive a model change. The reader is released first: the replayed
     * segments restart from the beginning of the recording. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.releaseResources();
        await this.encounterRepository.deleteTranscription(encounterId);
    }

    /** Whisper dates its segments over the whole 30 s window: a timestamp past
     * the segment's own bounds is a tail the VAD never heard, so the turn is
     * clamped to the segment (never overlapping the next one) or dropped. */
    private buildSegmentTurns(segment: AsrSegment, transcription: AsrTranscription): SpeechTurn[] {
        const segmentStartMs = segment.getStartMs();
        const segmentEndMs = segment.getEndMs();
        const turns: SpeechTurn[] = [];
        for (const speechSegment of transcription.segments) {
            if (speechSegment.text.trim() === '') {
                continue; // a dated segment without words: nothing to persist
            }
            const startTime = segmentStartMs + Math.max(0, speechSegment.startMs);
            const endTime = Math.min(segmentStartMs + speechSegment.endMs, segmentEndMs);
            if (endTime <= startTime) {
                continue; // dated at or past the last VAD speech: hallucinated tail
            }
            turns.push(
                new SpeechTurn(
                    uuidv4(),
                    startTime,
                    endTime,
                    speechSegment.text,
                    SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
                    speechSegment.confidence,
                    transcription.languageTag,
                    null,
                    segment.getSegmentIndex(),
                ),
            );
        }
        if (turns.length < transcription.segments.length) {
            this.logger.debug('[AsrStep] dated segments outside the vad bounds dropped', {
                encounterUuid: segment.getEncounterId(),
                segmentIndex: segment.getSegmentIndex(),
                nbDropped: transcription.segments.length - turns.length,
            });
        }

        return turns;
    }

    private async transcribeSegment(
        encounter: Encounter,
        engine: AsrEngine,
        language: string,
        reader: RecordingSampleReader,
        segment: AsrSegment,
        startSample: number,
    ): Promise<void> {
        const startedAt = Date.now();
        const endSample = Math.round(AudioFormat.getNbSamplesOf(segment.getEndMs()));
        const samples = await reader.read(startSample, endSample);
        const transcription = await engine.transcribe(this.inputNormalizer.normalize(samples), new AsrTranscriptionOptions(language));
        const turns = this.buildSegmentTurns(segment, transcription);
        const profile = engine.getProfile();
        const identity = profile.identity;
        await this.encounterRepository.replaceSegmentTurns(
            encounter,
            identity.name,
            identity.version,
            identity.bundleChecksum,
            segment.getSegmentIndex(),
            turns,
        );
        this.decodeJournal.log(
            new AsrSegmentDecodeReport(
                encounter.getUuid(),
                segment.getSegmentIndex(),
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

        this.logger.debug('[AsrStep] segment transcribed', {
            encounterUuid: encounter.getUuid(),
            segmentIndex: segment.getSegmentIndex(),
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
            Container.get(AsrSegmentRepository),
            Container.get(EncounterRepository),
            Container.get(AsrDecodeJournal),
            Container.get(AsrInputNormalizer),
            Container.get(AppLogger),
        ),
);
