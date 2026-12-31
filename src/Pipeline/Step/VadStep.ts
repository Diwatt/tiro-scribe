import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';
import { AsrEngineProfile, AsrEngineSetting } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { EventLoop } from '@/Core/EventLoop';
import { ResumableRecordingCutter } from '../Cut/ResumableRecordingCutter';
import { AudioCutterPolicy } from '../Cut/Value/AudioCutterPolicy';
import { AudioCutterTuning } from '../Cut/Value/AudioCutterTuning';
import type { CutPhrase } from '../Cut/Value/CutPhrase';
import { VadProbabilityTrack } from '../../Entity/Value/VadProbabilityTrack';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepDemand } from '../Throttle/Value/StepDemand';
import { PipelinePhase, PipelineStopwatch } from '../Value/PipelineStopwatch';
import type { Step } from './Step';

/**
 * VadStep - the background vad pass: cuts the encrypted recording through the
 * exact production stack (VadFramer + Silero VAD + AudioCutter) with the
 * cut held open across jobs (ResumableRecordingCutter). One job covers one audio
 * slice of jobSliceMs (~60 s, calibrated on device), persisting every run the
 * slice closed; the covered audio is the cursor. The cut belongs to ONE
 * encounter: another encounter's job closes it and the next job re-opens its
 * own recording. The pass replays from the beginning once per interruption - a
 * fresh cut is deterministic from a fresh VAD state, already persisted runs
 * (endMs <= cursor) are skipped, and the final card is identical to an
 * uninterrupted run, to the millisecond. The job that exhausts the recording
 * also persists the per-frame speech probabilities it produced, so the
 * diarization replay can reuse them instead of running Silero again.
 */
export class VadStep implements Step {
    public static readonly MODEL_VERSION = 'silero-vad@6.3';
    /** [TO BE CALIBRATED ON DEVICE] runtime plus model headroom. */
    public static readonly ESTIMATED_RAM_BYTES = 64_000_000;
    /** [TO BE CALIBRATED ON DEVICE] the audio one vad job covers. */
    public static readonly JOB_SLICE_MS = 60_000;
    /** One event-loop yield every 16 decrypted chunks (~8 s of audio); the
     * abort signal stays checked on every chunk. */
    public static readonly YIELD_EVERY_N_CHUNKS = 16;

    public readonly key = StepKey.Vad;
    public readonly dependsOn: readonly StepKey[] = [];
    public readonly cursorUnit = CursorUnit.Ms;
    public readonly modelVersion = VadStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = true;
    public readonly isAudioRequired = true;
    public readonly supersededVersions: readonly string[] = [];
    public readonly requirements: StepDemand = new StepDemand({
        capabilities: [Vad.CAPABILITY],
        estimatedRamBytes: VadStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    private recordingCut: ResumableRecordingCutter | null = null;
    private recordingCutEncounterId: string | null = null;
    private recordingCutMaxRunMs: number | null = null;

    public constructor(
        private readonly sampleConverter: PcmSampleConverter,
        private readonly asrEngineSetting: AsrEngineSetting,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly vadTrackRepository: EncounterVadTrackRepository,
        private readonly logger: AppLogger,
        private readonly jobSliceMs: number = VadStep.JOB_SLICE_MS,
    ) {}

    public isEnabledFor(): boolean {
        return true;
    }

    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });

        return encounter != null && encounter.getTotalDuration() > cursor;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return (await this.spokenPhraseRepository.count({ encounterId })) > 0;
    }

    /** The audio the live pass already cut and persisted during the capture:
     * the offline pass replays only what comes after it. */
    public async getPersistedCursor(encounter: Encounter): Promise<number> {
        return encounter.getLiveVadCoveredMs();
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<number> {
        const vad = models.get<Vad>(Vad.CAPABILITY);
        const encounter = await this.requireEncounter(encounterId);
        const recordingCut = await this.getOpenCut(encounter, vad);
        const timings = new PipelineStopwatch();
        const sliceEndMs = cursor + this.jobSliceMs;
        const runs: CutPhrase[] = [];
        let nbChunksRead = 0;
        let yieldMs = 0;

        while (!recordingCut.isExhausted() && recordingCut.getCoveredMs() < sliceEndMs) {
            if (signal.aborted) {
                // aborted: the consumed audio is discarded, the job persists
                // nothing and a fresh cut replays the stream deterministically
                await this.releaseResources();

                return cursor;
            }
            runs.push(...(await recordingCut.cutNextChunk(timings)));
            nbChunksRead += 1;
            // the JS thread breathes every 16 chunks: the timers and the UI get
            // a window back without paying a frame per 512 ms chunk
            if (nbChunksRead % VadStep.YIELD_EVERY_N_CHUNKS === 0) {
                const yieldStartedAt = Date.now();
                await EventLoop.yield();
                yieldMs += Date.now() - yieldStartedAt;
            }
        }
        runs.push(...(await recordingCut.cutRemainder(timings)));

        // a stream that ends before its declared duration is consumed in full:
        // the covered audio is the truth, the declared duration is stale
        if (recordingCut.isExhausted() && recordingCut.getCoveredMs() < encounter.getTotalDuration()) {
            this.logger.error('[VadStep] recording stream ended before its declared duration', {
                encounterUuid: encounterId,
                coveredMs: recordingCut.getCoveredMs(),
                declaredMs: encounter.getTotalDuration(),
            });
        }

        for (const asrInput of runs) {
            // every emission persists: the replace is idempotent by bounds, and a
            // maxRun split emits its phrase one slice after the slice its endMs belongs to
            await this.spokenPhraseRepository.replacePhrasesStartingBetween(
                encounterId,
                asrInput.startMs,
                asrInput.endMs,
                [SpokenPhrase.create(encounterId, asrInput.startMs, asrInput.endMs, this.modelVersion)],
            );
        }

        if (recordingCut.isExhausted()) {
            await this.vadTrackRepository.save(
                encounterId,
                this.modelVersion,
                new VadProbabilityTrack(recordingCut.getSpeechProbabilities()),
            );
        }

        const newCursor = recordingCut.isExhausted()
            ? encounter.getTotalDuration()
            : Math.max(cursor, recordingCut.getCoveredMs());

        this.logger.debug('[VadStep] job done', {
            encounterUuid: encounterId,
            coveredMs: newCursor,
            nbRuns: runs.length,
            decryptMs: timings.getMs(PipelinePhase.Decrypt),
            convertMs: timings.getMs(PipelinePhase.Convert),
            vadMs: timings.getMs(PipelinePhase.Vad),
            yieldMs,
        });

        return newCursor;
    }

    /** The open cut of the pass: the worker releases it when the pass stops
     * or finishes, and the next pass replays from the recording's beginning. */
    public async releaseResources(): Promise<void> {
        if (this.recordingCut == null) {
            return;
        }
        const recordingCut = this.recordingCut;
        this.recordingCut = null;
        this.recordingCutEncounterId = null;
        this.recordingCutMaxRunMs = null;
        await recordingCut.close();
    }

    /** The phrase map is rebuilt from the recording, the source of truth: an
     * invalidation replay releases the open cut, deletes the rows and
     * replays the whole stream. The live cursor is part of the persisted vad
     * state: a stale seed must never make the replay skip the stream. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.releaseResources();
        await this.spokenPhraseRepository.deleteByEncounter(encounterId);
        await this.vadTrackRepository.deleteByEncounter(encounterId);
        await this.encounterRepository.updateLiveVadCoveredMsById(encounterId, 0);
    }

    /** The cutter policy follows the active ASR profile at pass time: a
     * DevConsole engine switch reopens the cut with the new phrase cap. */
    protected createCutterPolicy(): AudioCutterPolicy {
        const profile = AsrEngineProfile.getProfile(this.asrEngineSetting.getKind());

        return AudioCutterPolicy.createForAsr(
            profile.maxRunMs,
            new AudioCutterTuning(profile.energySearchMs, profile.microPauseMinFrames, profile.tailPaddingMs),
        );
    }

    /** The cut belongs to one encounter: another encounter's job, an engine
     * switch or a cut closed by an internal error drops the held one. */
    private async getOpenCut(encounter: Encounter, vad: Vad): Promise<ResumableRecordingCutter> {
        const cutterPolicy = this.createCutterPolicy();
        const isAnotherEncounter = this.recordingCut != null && this.recordingCutEncounterId !== encounter.getUuid();
        const isPolicyChanged = this.recordingCut != null && this.recordingCutMaxRunMs !== cutterPolicy.maxRunMs;
        if (isAnotherEncounter || isPolicyChanged || (this.recordingCut?.isClosed() ?? false)) {
            await this.releaseResources();
        }
        if (this.recordingCut == null) {
            this.recordingCut = await ResumableRecordingCutter.open(
                vad,
                this.sampleConverter,
                cutterPolicy,
                this.getEncryptedPath(encounter),
            );
            this.recordingCutEncounterId = encounter.getUuid();
            this.recordingCutMaxRunMs = cutterPolicy.maxRunMs;
        }

        return this.recordingCut;
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The vad step found no encounter ${encounterId}`);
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
}

Container.register(
    VadStep,
    () =>
        new VadStep(
            Container.get(PcmSampleConverter),
            Container.get(AsrEngineSetting),
            Container.get(SpokenPhraseRepository),
            Container.get(EncounterRepository),
            Container.get(EncounterVadTrackRepository),
            Container.get(AppLogger),
        ),
);
