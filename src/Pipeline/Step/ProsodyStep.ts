import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/StepKey';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { PipelineException } from '@/Exception';
import { ModelConfigResolver } from '@/InferenceModel';
import { Pitch } from '@/InferenceModel/Pitch';
import { Vad } from '@/InferenceModel/Vad';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';
import { DeviceModelReader } from '@/Service';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import { EncounterSignalToNoiseAnalyzer } from '../Prosody/Quality/EncounterSignalToNoiseAnalyzer';
import type { EncounterSignalToNoiseReading } from '../Prosody/Quality/Value/EncounterSignalToNoiseReading';
import { VoiceActivityTrace } from '../Prosody/Quality/Value/VoiceActivityTrace';
import { VoiceActivityTraceBuilder } from '../Prosody/Quality/VoiceActivityTraceBuilder';
import { SpeechTurnProsodyAnalyzer } from '../Prosody/SpeechTurn/SpeechTurnProsodyAnalyzer';
import type { SpeechTurnProsody } from '../Prosody/SpeechTurn/Value/SpeechTurnProsody';
import { RecordingReaderCache } from '../Recording/RecordingReaderCache';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepRequirements } from '../Throttle/Value/StepRequirements';
import type { Step } from './Step';

/**
 * ProsodyStep - ONE attributed turn per job over the raw decrypted PCM, then
 * the final encounter job builds the Silero voice activity trace and measures
 * the encounter acoustic quality. Rows update in place on replay.
 */
export class ProsodyStep implements Step {
    /** The artifact identity of the pass: a model or DSP change invalidates it. */
    public static readonly MODEL_VERSION = 'prosody@2.0.0';
    /** The DSP algorithm version stamped on every row (intensity, articulation, quality). */
    public static readonly DSP_VERSION = 'prosody-dsp@2.2.0';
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
        capabilities: [Pitch.CAPABILITY, Vad.CAPABILITY],
        estimatedRamBytes: ProsodyStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly heldReader: RecordingReaderCache,
        private readonly metricsRepository: TurnProsodyMetricsRepository,
        private readonly acousticQualityRepository: EncounterAcousticQualityRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly prosodyAnalyzer: SpeechTurnProsodyAnalyzer,
        private readonly signalToNoiseAnalyzer: EncounterSignalToNoiseAnalyzer,
        private readonly voiceActivityTraceBuilder: VoiceActivityTraceBuilder,
        private readonly deviceModelReader: DeviceModelReader,
        private readonly logger: AppLogger,
    ) {}

    public async clearOutput(encounterId: string): Promise<void> {
        await this.releaseResources();
        await this.metricsRepository.deleteByEncounter(encounterId);
        await this.acousticQualityRepository.deleteByEncounter(encounterId);
    }

    public async getPersistedCursorOf(_encounter: Encounter): Promise<number> {
        return 0;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        if ((await this.metricsRepository.countForEncounter(encounterId)) > 0) {
            return true;
        }

        return (await this.acousticQualityRepository.findByEncounter(encounterId)) !== null;
    }

    public isEnabledFor(): boolean {
        return true;
    }

    /** One turn job per turn, then the final encounter-quality job once every turn ran. */
    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            return false;
        }
        const transcription = await this.encounterRepository.findTranscription(encounter);
        if (transcription === null) {
            return false;
        }
        const nbTurns = transcription.getSpeechTurns().length;
        if (nbTurns > cursor) {
            return true;
        }
        if (nbTurns !== cursor) {
            return false;
        }

        return (await this.acousticQualityRepository.findByEncounter(encounterId)) === null;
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
        if (cursor < turns.length) {
            return this.measureTurn(encounter, turns[cursor] as SpeechTurn, cursor, models);
        }
        if (cursor === turns.length) {
            return this.measureAcousticQuality(encounter, cursor, models);
        }

        return cursor; // nothing left beyond the cursor: the job is done
    }

    private buildMetricsRow(
        encounterId: string,
        turn: SpeechTurn,
        prosody: SpeechTurnProsody,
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
            nbSyllables: prosody.nbSyllables,
            pitchHistogram: [...prosody.pitchHistogram.counts],
            highFrequencyEnergyRatioDb: prosody.highFrequencyEnergyRatioDb,
            voicePeriodicityDb: prosody.voicePeriodicityDb,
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

    private async measureAcousticQuality(
        encounter: Encounter,
        cursor: number,
        models: ReservedModels,
    ): Promise<number> {
        const encounterId = encounter.getUuid();
        const trace = await this.readVoiceActivityTrace(encounter, models);
        const reading = await this.readEncounterSignalToNoise(encounter, trace);
        await this.acousticQualityRepository.save(
            new EncounterAcousticQuality({
                encounterId,
                signalToNoiseDb: reading?.signalToNoiseDb ?? null,
                speechLevelDbfs: reading?.speechLevelDbfs ?? null,
                noiseFloorDbfs: reading?.noiseFloorDbfs ?? null,
                voiceActivityIntervals: trace.toJson(),
                deviceModel: this.deviceModelReader.read(),
                dspVersion: ProsodyStep.DSP_VERSION,
            }),
        );
        this.logger.debug('[ProsodyStep] encounter quality measured', {
            encounterUuid: encounterId,
            signalToNoiseDb: reading?.signalToNoiseDb ?? null,
            speechLevelDbfs: reading?.speechLevelDbfs ?? null,
            noiseFloorDbfs: reading?.noiseFloorDbfs ?? null,
            nbVoiceActivityIntervals: trace.intervals.length,
        });

        return cursor + 1;
    }

    private async measureTurn(
        encounter: Encounter,
        turn: SpeechTurn,
        cursor: number,
        models: ReservedModels,
    ): Promise<number> {
        const modelConfig = await this.modelConfigResolver.findInstalled(Pitch.CAPABILITY);
        if (modelConfig === null) {
            throw new PipelineException('The prosody step holds no installed pitch model for the reserved job');
        }
        const samples = await this.readTurnSamples(encounter, turn);
        const startedAtMs = Date.now();
        const prosody = await this.prosodyAnalyzer.analyze(samples, turn, models.get<Pitch>(Pitch.CAPABILITY));
        await this.metricsRepository.saveTurn(
            this.buildMetricsRow(encounter.getUuid(), turn, prosody, modelConfig.id, modelConfig.version),
        );
        this.logger.debug('[ProsodyStep] turn measured', {
            encounterUuid: encounter.getUuid(),
            turnIndex: cursor,
            nbFrames: prosody.pitch.nbFrames,
            elapsedMs: Date.now() - startedAtMs,
        });

        return cursor + 1;
    }

    private async readEncounterSignalToNoise(
        encounter: Encounter,
        trace: VoiceActivityTrace,
    ): Promise<EncounterSignalToNoiseReading | null> {
        if (trace.intervals.length === 0 || encounter.getTotalDuration() <= 0) {
            return null;
        }
        const reader = await this.heldReader.getReaderFor(
            encounter.getUuid(),
            this.getEncryptedPathOf(encounter),
            0,
        );

        return this.signalToNoiseAnalyzer.analyze(encounter, trace, reader);
    }

    private async readVoiceActivityTrace(
        encounter: Encounter,
        models: ReservedModels,
    ): Promise<VoiceActivityTrace> {
        if (encounter.getTotalDuration() <= 0) {
            return new VoiceActivityTrace([]);
        }
        const reader = await this.heldReader.getReaderFor(
            encounter.getUuid(),
            this.getEncryptedPathOf(encounter),
            0,
        );

        return this.voiceActivityTraceBuilder.build(encounter, reader, models.get<Vad>(Vad.CAPABILITY));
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
            Container.get(EncounterAcousticQualityRepository),
            Container.get(EncounterRepository),
            Container.get(ModelConfigResolver),
            Container.get(SpeechTurnProsodyAnalyzer),
            Container.get(EncounterSignalToNoiseAnalyzer),
            Container.get(VoiceActivityTraceBuilder),
            Container.get(DeviceModelReader),
            Container.get(AppLogger),
        ),
);
