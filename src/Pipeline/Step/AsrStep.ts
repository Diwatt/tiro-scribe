import { v4 as uuidv4 } from 'uuid';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { AsrSegment } from '@/Entity/AsrSegment';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';
import type { AsrEngine, AsrTranscription, AsrTranscriptionReport } from '@/InferenceModel/Asr';
import { AsrEngineProfile, AsrEngineSetting, AsrTranscriptionRequest } from '@/InferenceModel/Asr';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { AsrDecodeJournal } from '../AsrDecodeJournal';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import { RecordingReaderCache } from '../Recording/RecordingReaderCache';
import type { RecordingSampleReader } from '../Recording/RecordingSampleReader';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepDemand } from '../Throttle/Value/StepDemand';
import { AsrSegmentDecodeReport } from '../Value/AsrSegmentDecodeReport';
import type { Step } from './Step';
import { StepJobTiming } from './Value/StepJobTiming';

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
    /** The default Whisper artifact identity: the queue items' invalidation
     * key. The active engine profile owns the live value; the engine instance
     * reports the same at runtime and it is what the transcription row carries. */
    public static readonly MODEL_VERSION = AsrEngineProfile.WHISPER.modelVersion;
    /** [TO BE CALIBRATED ON DEVICE] Whisper quantized encoder plus decoder plus mel buffers. */
    public static readonly ESTIMATED_RAM_BYTES = AsrEngineProfile.WHISPER.estimatedRamBytes;
    /** A truncated tail shorter than this is not worth a second decode; the
     * retry also needs a strictly positive loop break so the slice advances. */
    public static readonly MIN_RETRY_AUDIO_MS = 1_000;
    /** An interior segment shorter than this wastes a near-fixed encoder call
     * on a few seconds of audio: it warns (packing stays untouched until the
     * tuning export measures its real frequency). */
    public static readonly SHORT_INTERIOR_THRESHOLD_MS = 8_000;

    public readonly key = StepKey.Asr;
    public readonly dependsOn: readonly StepKey[] = [StepKey.AsrSegmentPlanning];
    public readonly cursorUnit = CursorUnit.SegmentIndex;
    public readonly isCoveredByExistingTranscription = true;
    public readonly isAudioRequired = true;
    public readonly supersededVersions: readonly string[] = [];

    private lastJobTiming: StepJobTiming | null = null;

    public constructor(
        private readonly heldReader: RecordingReaderCache,
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly decodeJournal: AsrDecodeJournal,
        private readonly logger: AppLogger,
        private readonly asrEngineSetting: AsrEngineSetting,
    ) {}

    /** The queue invalidation key follows the active engine profile. */
    public get modelVersion(): string {
        return this.getProfile().modelVersion;
    }

    /** The memory floor follows the active engine profile. */
    public get requirements(): StepDemand {
        return new StepDemand({
            capabilities: [AsrEngineProfile.CAPABILITY],
            estimatedRamBytes: this.getProfile().estimatedRamBytes,
            canUseAccelerator: false,
        });
    }

    public isEnabledFor(): boolean {
        return true;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.encounterRepository.existsTranscription(encounterId);
    }

    public async getPersistedCursor(_encounter: Encounter): Promise<number> {
        return 0;
    }

    public getLastJobTiming(): StepJobTiming | null {
        return this.lastJobTiming;
    }

    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        return this.asrSegmentRepository.existsAtIndex(encounterId, cursor);
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything: the job persists nothing
        }
        const encounter = await this.requireEncounter(encounterId);
        const engine = models.get<AsrEngine>(AsrEngineProfile.CAPABILITY);
        const language = encounter.getLanguageTag() ?? Encounter.DEFAULT_LANGUAGE_TAG;
        const segment = await this.asrSegmentRepository.findAtIndex(encounterId, cursor);
        if (segment == null) {
            return cursor; // nothing left beyond the cursor: the job is done
        }

        const startSample = Math.round(AudioFormat.getNbSamples(segment.getStartMs()));
        const reader = await this.heldReader.getReaderFor(encounterId, this.getEncryptedPath(encounter), startSample);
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
    private buildSegmentTurns(segment: AsrSegment, transcription: AsrTranscription, offsetMs = 0): SpeechTurn[] {
        const segmentStartMs = segment.getStartMs();
        const segmentEndMs = segment.getEndMs();
        const turns: SpeechTurn[] = [];
        for (const speechSegment of transcription.segments) {
            if (speechSegment.text.trim() === '') {
                continue; // a dated segment without words: nothing to persist
            }
            const startTime = segmentStartMs + offsetMs + Math.max(0, speechSegment.startMs);
            const endTime = Math.min(segmentStartMs + offsetMs + speechSegment.endMs, segmentEndMs);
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
        const endSample = Math.round(AudioFormat.getNbSamples(segment.getEndMs()));
        const samples = await reader.read(startSample, endSample);
        const transcription = await engine.transcribe(samples, new AsrTranscriptionRequest(language));
        const turns = this.buildSegmentTurns(segment, transcription);
        const retriedTurns = await this.retryAfterLoopBreak(
            encounter,
            engine,
            language,
            samples,
            segment,
            transcription,
        );
        const mergedTurns = this.mergeRetryTurns(turns, retriedTurns, segment, transcription.report);
        const profile = engine.getProfile();
        const identity = profile.identity;
        await this.encounterRepository.replaceSegmentTurns(
            encounter,
            identity.name,
            identity.version,
            identity.bundleChecksum,
            segment.getSegmentIndex(),
            mergedTurns,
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

        const transcribeMs = Date.now() - startedAt;
        const audioDurationMs = segment.getEndMs() - segment.getStartMs();
        const rtf = audioDurationMs > 0 ? Math.round((transcribeMs / audioDurationMs) * 1000) / 1000 : null;
        this.logger.debug('[AsrStep] segment transcribed', {
            encounterUuid: encounter.getUuid(),
            segmentIndex: segment.getSegmentIndex(),
            nbTurns: mergedTurns.length,
            transcribeMs,
            audioDurationMs,
            rtf,
        });
        this.lastJobTiming = await this.buildJobTiming(encounter.getUuid(), segment, audioDurationMs, transcribeMs, rtf);
    }

    /** The segment's place in its plan: interior segments are neither the
     * first nor the last; a short interior one warns with its neighbouring
     * silences so the packing tuning can be measured before it is touched. */
    private async buildJobTiming(
        encounterUuid: string,
        segment: AsrSegment,
        audioDurationMs: number,
        transcribeMs: number,
        rtf: number | null,
    ): Promise<StepJobTiming> {
        const segmentIndex = segment.getSegmentIndex();
        const totalSegments = await this.asrSegmentRepository.countForEncounter(encounterUuid);
        const isInterior = segmentIndex > 0 && segmentIndex < totalSegments - 1;
        const isShortInterior = isInterior && audioDurationMs < AsrStep.SHORT_INTERIOR_THRESHOLD_MS;
        let gapBeforeMs: number | null = null;
        let gapAfterMs: number | null = null;
        if (isShortInterior) {
            const previousSegment = await this.asrSegmentRepository.findAtIndex(encounterUuid, segmentIndex - 1);
            const nextSegment = await this.asrSegmentRepository.findAtIndex(encounterUuid, segmentIndex + 1);
            gapBeforeMs = previousSegment != null ? segment.getStartMs() - previousSegment.getEndMs() : null;
            gapAfterMs = nextSegment != null ? nextSegment.getStartMs() - segment.getEndMs() : null;
            this.logger.warn('[AsrStep] short interior segment', {
                encounterUuid,
                segmentIndex,
                totalSegments,
                audioDurationMs,
                gapBeforeMs,
                gapAfterMs,
                transcribeMs,
                rtf,
            });
        }

        return new StepJobTiming(encounterUuid, segmentIndex, totalSegments, isInterior, isShortInterior, audioDurationMs, transcribeMs, rtf);
    }

    /** The one bounded retry of a truncated segment: restart at the cut timestamp,
     * decode the remaining tail once, and accept it only when it does not loop
     * itself. The retry REPLACES the first-pass turns it covers: a first-pass
     * turn still spanning the break (a flagged suspected-loop piece keeps its
     * text until the retry answers) is dropped, never duplicated. Counters go
     * to the debug log, never the journal entry of the segment: the journal
     * keeps one report per segment. */
    private async retryAfterLoopBreak(
        encounter: Encounter,
        engine: AsrEngine,
        language: string,
        samples: Float32Array,
        segment: AsrSegment,
        firstPass: AsrTranscription,
    ): Promise<SpeechTurn[]> {
        const loopBreakMs = firstPass.report.loopBreakMs;
        if (!firstPass.report.isTruncated || loopBreakMs == null || loopBreakMs <= 0) {
            return [];
        }
        const remainingMs = segment.getEndMs() - (segment.getStartMs() + loopBreakMs);
        if (remainingMs < AsrStep.MIN_RETRY_AUDIO_MS) {
            return []; // nothing useful after the cut
        }
        const fromSample = Math.round(AudioFormat.getNbSamples(loopBreakMs));
        if (fromSample >= samples.length) {
            return []; // the cut sits past the slice: no progress possible
        }
        const retry = await engine.transcribe(samples.subarray(fromSample), new AsrTranscriptionRequest(language));
        this.logger.debug('[AsrStep] truncated segment retried once from the last reliable timestamp', {
            encounterUuid: encounter.getUuid(),
            segmentIndex: segment.getSegmentIndex(),
            fromMs: loopBreakMs,
            remainingMs,
            nbSegments: retry.segments.length,
            isTruncated: retry.report.isTruncated,
            nbLoopBreaks: retry.report.nbLoopBreaks,
            nbGeneratedTokens: retry.report.nbGeneratedTokens,
        });
        if (retry.report.isTruncated) {
            return []; // a looping retry never replaces the first pass, and never retries again
        }

        return this.buildSegmentTurns(segment, retry, loopBreakMs);
    }

    /** Keeps the first-pass turns the retry does not cover: a turn ending at or
     * before the break stays, one still spanning it is replaced by the retry's
     * own turns over the same audio. Without a retry the first pass wins as is. */
    private mergeRetryTurns(
        firstPassTurns: SpeechTurn[],
        retriedTurns: SpeechTurn[],
        segment: AsrSegment,
        report: AsrTranscriptionReport,
    ): SpeechTurn[] {
        if (retriedTurns.length === 0) {
            return firstPassTurns;
        }
        const breakMs = segment.getStartMs() + (report.loopBreakMs ?? 0);

        return firstPassTurns
            .filter((turn) => turn.endTime <= breakMs)
            .concat(retriedTurns)
            .sort((first, second) => first.startTime - second.startTime);
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The asr step found no encounter ${encounterId}`);
        }

        return encounter;
    }

    private getEncryptedPath(encounter: Encounter): string {
        const encryptedPath = encounter.getEncryptedAudioPaths()[0];
        if (encryptedPath == null || encryptedPath === '') {
            throw new PipelineException(`The encounter ${encounter.getUuid()} carries no encrypted audio path`);
        }

        return encryptedPath;
    }

    private getProfile(): AsrEngineProfile {
        return AsrEngineProfile.getProfile(this.asrEngineSetting.getKind());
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
            Container.get(AppLogger),
            Container.get(AsrEngineSetting),
        ),
);
