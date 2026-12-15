import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/StepKey';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { PipelineException } from '@/Exception';
import { ModelConfigResolver } from '@/InferenceModel';
import { Pitch } from '@/InferenceModel/Pitch';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import { TurnProsodyAnalyzer } from '../Prosody/TurnProsodyAnalyzer';
import type { TurnProsody } from '../Prosody/Value/TurnProsody';
import { RecordingReaderCache } from '../Recording/RecordingReaderCache';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepRequirements } from '../Throttle/Value/StepRequirements';
import type { Step } from './Step';

/**
 * ProsodyStep - the offline prosody pass, ONE attributed turn per job (cursor
 * = turn index): it reads the raw decrypted PCM of the turn (the ASR
 * normalizer never touched it) and persists the three J5 measure families
 * per turn through the CREPE pitch model and the DSP. The recording reader is
 * held across jobs and released by the worker when the pass stops or
 * finishes. A replay updates the turn row in place, so a crash never duplicates a
 * measure.
 */
export class ProsodyStep implements Step {
    /** The artifact identity of the pass: a model or DSP change invalidates it. */
    public static readonly MODEL_VERSION = 'prosody@1.0.0';
    /** The DSP algorithm version stamped on every row (intensity, rate). */
    public static readonly DSP_VERSION = 'prosody-dsp@1.0.0';
    /** [TO BE CALIBRATED ON DEVICE] the crepe-tiny encoder plus its frame buffers. */
    public static readonly ESTIMATED_RAM_BYTES = 64_000_000;

    public readonly key = StepKey.Prosody;
    public readonly dependsOn: readonly StepKey[] = [StepKey.SpeakerAttribution];
    public readonly cursorUnit = CursorUnit.TurnIndex;
    public readonly modelVersion = ProsodyStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = false;
    public readonly supersededVersions: readonly string[] = [];
    public readonly isAudioRequired = true;
    public readonly requirements: StepRequirements = new StepRequirements({
        capabilities: [Pitch.CAPABILITY],
        estimatedRamBytes: ProsodyStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly heldReader: RecordingReaderCache,
        private readonly metricsRepository: TurnProsodyMetricsRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly prosodyAnalyzer: TurnProsodyAnalyzer,
        private readonly logger: AppLogger,
    ) {}

    public async clearOutput(encounterId: string): Promise<void> {
        await this.releaseResources();
        await this.metricsRepository.deleteByEncounter(encounterId);
    }

    public async getPersistedCursorOf(_encounter: Encounter): Promise<number> {
        return 0;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return (await this.metricsRepository.countForEncounter(encounterId)) > 0;
    }

    public isEnabledFor(): boolean {
        return true;
    }

    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            return false;
        }

        return (await this.getOrderedTurnsOf(encounter)).length > cursor;
    }

    /** The recording reader held open across jobs: the worker releases it when
     * the pass stops or finishes. */
    public async releaseResources(): Promise<void> {
        await this.heldReader.release();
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
        const turns = await this.getOrderedTurnsOf(encounter);
        const turn = turns[cursor];
        if (turn == null) {
            return cursor; // nothing left beyond the cursor: the job is done
        }
        const modelConfig = await this.modelConfigResolver.findInstalled(Pitch.CAPABILITY);
        if (modelConfig === null) {
            throw new PipelineException('The prosody step holds no installed pitch model for the reserved job');
        }
        const samples = await this.readTurnSamples(encounter, turn);
        const startedAtMs = Date.now();
        const prosody = await this.prosodyAnalyzer.analyze(samples, turn, models.get<Pitch>(Pitch.CAPABILITY));
        await this.metricsRepository.saveTurn(
            this.buildMetricsRow(encounterId, turn, prosody, modelConfig.id, modelConfig.version),
        );
        this.logger.debug('[ProsodyStep] turn measured', {
            encounterUuid: encounterId,
            turnIndex: cursor,
            nbFrames: prosody.pitch.nbFrames,
            elapsedMs: Date.now() - startedAtMs,
        });

        return cursor + 1;
    }

    private buildMetricsRow(
        encounterId: string,
        turn: SpeechTurn,
        prosody: TurnProsody,
        modelName: string,
        modelVersion: string,
    ): TurnProsodyMetrics {
        return new TurnProsodyMetrics({
            encounterId,
            turnId: turn.id,
            segmentIndex: turn.segmentIndex,
            speakerLabel: turn.speakerLabel,
            startTime: turn.startTime,
            endTime: turn.endTime,
            nbFrames: prosody.pitch.nbFrames,
            voicedRatio: prosody.pitch.voicedRatio,
            medianPitchHz: prosody.pitch.medianHz,
            pitchDispersionSemitones: prosody.pitch.dispersionSemitones,
            averageIntensityDbfs: prosody.intensity.averageDbfs,
            intensityDispersionDb: prosody.intensity.dispersionDb,
            speakingRateWordsPerMinute: prosody.speechRate.wordsPerMinute,
            modelName,
            modelVersion,
            dspVersion: ProsodyStep.DSP_VERSION,
        });
    }

    private getEncryptedPathOf(encounter: Encounter): string {
        const encryptedPath = encounter.getEncryptedAudioPaths()[0];
        if (encryptedPath == null || encryptedPath === '') {
            throw new PipelineException(`The encounter ${encounter.getUuid()} carries no encrypted audio path`);
        }

        return encryptedPath;
    }

    private async getOrderedTurnsOf(encounter: Encounter): Promise<SpeechTurn[]> {
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const turns = transcription?.getSpeechTurns() ?? [];

        return [...turns].sort((first, second) => first.startTime - second.startTime || first.endTime - second.endTime);
    }

    private async readTurnSamples(encounter: Encounter, turn: SpeechTurn): Promise<Float32Array> {
        const startSample = Math.round(AudioFormat.getNbSamplesOf(turn.startTime));
        const endSample = Math.round(AudioFormat.getNbSamplesOf(turn.endTime));
        if (endSample <= startSample) {
            return new Float32Array(0); // a zero-duration turn carries no audio to measure
        }
        const reader = await this.heldReader.getReaderFor(
            encounter.getUuid(),
            this.getEncryptedPathOf(encounter),
            startSample,
        );

        return reader.read(startSample, endSample);
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The prosody step found no encounter ${encounterId}`);
        }

        return encounter;
    }
}

Container.register(
    ProsodyStep,
    () =>
        new ProsodyStep(
            Container.get(RecordingReaderCache),
            Container.get(TurnProsodyMetricsRepository),
            Container.get(EncounterRepository),
            Container.get(ModelConfigResolver),
            Container.get(TurnProsodyAnalyzer),
            Container.get(AppLogger),
        ),
);
