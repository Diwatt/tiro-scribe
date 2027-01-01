import type { ModelConfig } from '@/Api';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';
import { ModelConfigResolver } from '@/InferenceModel';
import { Pitch } from '@/InferenceModel/Pitch';
import { Vad } from '@/InferenceModel/Vad';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import { TurnProsodyRecordRepository } from '@/Repository/TurnProsodyRecordRepository';
import { DeviceModelReader } from '../DeviceState/DeviceModelReader';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import { EncounterAcousticQualityMeasurer } from '../Prosody/Quality/EncounterAcousticQualityMeasurer';
import { EncounterAcousticQualityReading } from '../Prosody/Quality/Value/EncounterAcousticQualityReading';
import { VoiceActivityTrace } from '../Prosody/Quality/Value/VoiceActivityTrace';
import { ProsodyTurnSelector } from '../Prosody/Reading/ProsodyTurnSelector';
import { ProsodyTurnRoute } from '../Prosody/Reading/Value/ProsodyTurnRoute';
import { SpeechTurnProsodyAnalyzer } from '../Prosody/SpeechTurn/SpeechTurnProsodyAnalyzer';
import type { SpeechTurnProsodyMode } from '../Prosody/SpeechTurn/Value/SpeechTurnProsodyMode';
import type { SpeechTurnProsodyTiming } from '../Prosody/SpeechTurn/Value/SpeechTurnProsodyTiming';
import { RecordingReaderCache } from '../Recording/RecordingReaderCache';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepDemand } from '../Throttle/Value/StepDemand';
import type { Step } from './Step';
import { VadStep } from './VadStep';
import { ProsodyInstrumentation } from './Value/ProsodyInstrumentation';
import { ProsodyRecordStore } from './Value/ProsodyRecordStore';
import { ProsodyTurnTotal } from './Value/ProsodyTurnTotal';

/**
 * ProsodyStep - ONE attributed turn per job over the raw decrypted PCM: patient
 * turns take the full CREPE + DSP path, therapist turns keep the light RMS
 * level, excluded turns read nothing. The final encounter job streams the
 * recording once for the voice activity trace and the acoustic quality.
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
    public readonly requirements: StepDemand = new StepDemand({
        capabilities: [Pitch.CAPABILITY, Vad.CAPABILITY],
        estimatedRamBytes: ProsodyStep.ESTIMATED_RAM_BYTES,
    });

    private cachedEncounterId: string | null = null;
    private cachedOrderedTurns: SpeechTurn[] | null = null;
    private cachedPitchModelConfig: ModelConfig | null = null;
    private isPitchModelConfigResolved = false;
    /** The measured turns of each encounter still in a pass, logged as one total per encounter. */
    private readonly turnTotalsByEncounter = new Map<string, ProsodyTurnTotal>();

    public constructor(
        private readonly store: ProsodyRecordStore,
        private readonly instrumentation: ProsodyInstrumentation,
        private readonly logger: AppLogger,
    ) {}

    public async clearOutput(encounterId: string): Promise<void> {
        await this.releaseResources();
        await this.store.turnProsodyRepository.deleteByEncounter(encounterId);
        await this.store.acousticQualityRepository.deleteByEncounter(encounterId);
    }

    public async getPersistedCursor(_encounter: Encounter): Promise<number> {
        return 0;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        if ((await this.store.turnProsodyRepository.countForEncounter(encounterId)) > 0) {
            return true;
        }

        return (await this.store.acousticQualityRepository.findByEncounter(encounterId)) !== null;
    }

    public isEnabledFor(): boolean {
        return true;
    }

    /** One turn job per turn, then the final encounter-quality job once every turn ran.
     * The turn count rides the pass cache: the transcription is read once per pass. */
    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const nbTurns = await this.readTurnCount(encounterId);
        if (nbTurns === null) {
            return false;
        }
        if (nbTurns > cursor) {
            return true;
        }
        if (nbTurns !== cursor) {
            return false;
        }

        return (await this.store.acousticQualityRepository.findByEncounter(encounterId)) === null;
    }

    /** The recording reader held open across jobs: the worker releases it when
     * the pass stops or finishes, and the pass cache goes with it. */
    public async releaseResources(): Promise<void> {
        this.invalidatePassCache();
        this.turnTotalsByEncounter.clear();
        await this.instrumentation.heldReader.release();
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
        const turns = await this.getOrderedTurns(encounter);
        if (cursor < turns.length) {
            return this.measureTurn(encounter, turns[cursor] as SpeechTurn, cursor, models);
        }
        if (cursor === turns.length) {
            return this.measureAcousticQuality(encounter, cursor, models);
        }

        return cursor; // nothing left beyond the cursor: the job is done
    }

    private getEncryptedPath(encounter: Encounter): string {
        const encryptedPath = encounter.getEncryptedAudioPaths()[0];
        if (encryptedPath == null || encryptedPath === '') {
            throw new PipelineException(`The encounter ${encounter.getUuid()} carries no encrypted audio path`);
        }

        return encryptedPath;
    }

    private async getOrderedTurns(encounter: Encounter): Promise<SpeechTurn[]> {
        this.resetPassCacheForEncounter(encounter.getUuid());
        if (this.cachedOrderedTurns !== null) {
            return this.cachedOrderedTurns;
        }
        const transcription = await this.store.encounterRepository.findTranscription(encounter);
        const orderedTurns = ProsodyStep.sortTurns(transcription?.getSpeechTurns() ?? []);
        this.cachedOrderedTurns = orderedTurns;

        return orderedTurns;
    }

    private async getPitchModelConfig(): Promise<ModelConfig> {
        if (this.isPitchModelConfigResolved && this.cachedPitchModelConfig !== null) {
            return this.cachedPitchModelConfig;
        }
        try {
            const modelConfig = await this.instrumentation.modelConfigResolver.findInstalled(Pitch.CAPABILITY);
            if (modelConfig === null) {
                throw new PipelineException('The prosody step holds no installed pitch model for the reserved job');
            }
            this.cachedPitchModelConfig = modelConfig;
            this.isPitchModelConfigResolved = true;

            return modelConfig;
        } catch (error: unknown) {
            this.invalidatePassCache();

            throw error;
        }
    }

    private addMeasuredTurn(encounterUuid: string, mode: SpeechTurnProsodyMode, timing: SpeechTurnProsodyTiming): void {
        const totals = this.turnTotalsByEncounter.get(encounterUuid) ?? new ProsodyTurnTotal();
        this.turnTotalsByEncounter.set(encounterUuid, totals.withTurn(mode, timing));
    }

    private invalidatePassCache(): void {
        this.cachedEncounterId = null;
        this.cachedOrderedTurns = null;
        this.cachedPitchModelConfig = null;
        this.isPitchModelConfigResolved = false;
    }

    /** One line per encounter: the measured turns added up, with the time each
     * stage took, instead of one line per turn. */
    private logEncounterTurnsMeasured(encounterUuid: string): void {
        const totals = this.turnTotalsByEncounter.get(encounterUuid) ?? new ProsodyTurnTotal();
        this.turnTotalsByEncounter.delete(encounterUuid);
        this.logger.debug('[ProsodyStep] encounter turns measured', {
            encounterUuid,
            nbTurns: totals.getNbTurns(),
            nbPatientTurns: totals.nbPatientTurns,
            nbTherapistTurns: totals.nbTherapistTurns,
            crepeMs: totals.timing.crepeMs,
            periodicityMs: totals.timing.periodicityMs,
            highFrequencyMs: totals.timing.highFrequencyMs,
            syllablesMs: totals.timing.syllablesMs,
            otherMs: totals.timing.otherMs,
            elapsedMs: totals.timing.elapsedMs,
        });
    }

    private async measureAcousticQuality(
        encounter: Encounter,
        cursor: number,
        models: ReservedModelCollection,
    ): Promise<number> {
        const encounterId = encounter.getUuid();
        const reading = await this.readAcousticQuality(encounter, models);
        const signalToNoise = reading.signalToNoise;
        await this.store.acousticQualityRepository.save(
            new EncounterAcousticQuality({
                encounterId,
                signalToNoiseDb: signalToNoise?.signalToNoiseDb ?? null,
                speechLevelDbfs: signalToNoise?.speechLevelDbfs ?? null,
                noiseFloorDbfs: signalToNoise?.noiseFloorDbfs ?? null,
                voiceActivityIntervals: reading.trace.toJson(),
                deviceModel: this.instrumentation.deviceModelReader.read(),
                dspVersion: ProsodyStep.DSP_VERSION,
            }),
        );
        this.logger.debug('[ProsodyStep] encounter quality measured', {
            encounterUuid: encounterId,
            signalToNoiseDb: signalToNoise?.signalToNoiseDb ?? null,
            speechLevelDbfs: signalToNoise?.speechLevelDbfs ?? null,
            noiseFloorDbfs: signalToNoise?.noiseFloorDbfs ?? null,
            nbVoiceActivityIntervals: reading.trace.intervals.length,
        });
        this.logEncounterTurnsMeasured(encounterId);
        this.invalidatePassCache();

        return cursor + 1;
    }

    private async measurePatientTurn(
        encounter: Encounter,
        turn: SpeechTurn,
        cursor: number,
        models: ReservedModelCollection,
    ): Promise<number> {
        const modelConfig = await this.getPitchModelConfig();
        const samples = await this.readTurnSamples(encounter, turn);
        const analysis = await this.instrumentation.prosodyAnalyzer.analyze(
            samples,
            turn,
            models.get<Pitch>(Pitch.CAPABILITY),
        );
        await this.store.turnProsodyRepository.saveTurn(
            TurnProsodyRecord.createForTurn(
                encounter.getUuid(),
                turn,
                analysis.prosody.getTurnProsodyMeasure(),
                modelConfig.id,
                modelConfig.version,
                ProsodyStep.DSP_VERSION,
            ),
        );
        this.addMeasuredTurn(encounter.getUuid(), analysis.mode, analysis.timing);

        return cursor + 1;
    }

    private async measureTherapistTurn(encounter: Encounter, turn: SpeechTurn, cursor: number): Promise<number> {
        const samples = await this.readTurnSamples(encounter, turn);
        const analysis = this.instrumentation.prosodyAnalyzer.measureIntensity(samples);
        await this.store.turnProsodyRepository.saveTurn(
            TurnProsodyRecord.createIntensityOnlyForTurn(
                encounter.getUuid(),
                turn,
                analysis.intensity.averageDbfs,
                analysis.intensity.dispersionDb,
                ProsodyStep.DSP_VERSION,
            ),
        );
        this.addMeasuredTurn(encounter.getUuid(), analysis.mode, analysis.timing);

        return cursor + 1;
    }

    private async measureTurn(
        encounter: Encounter,
        turn: SpeechTurn,
        cursor: number,
        models: ReservedModelCollection,
    ): Promise<number> {
        const route = this.instrumentation.turnSelector.getRoute(turn);
        if (route === ProsodyTurnRoute.Excluded) {
            this.logger.debug('[ProsodyStep] turn skipped', {
                encounterUuid: encounter.getUuid(),
                turnIndex: cursor,
                speakerLabel: turn.speakerLabel,
            });

            return cursor + 1;
        }
        if (route === ProsodyTurnRoute.Therapist) {
            return this.measureTherapistTurn(encounter, turn, cursor);
        }

        return this.measurePatientTurn(encounter, turn, cursor, models);
    }

    private async readAcousticQuality(
        encounter: Encounter,
        models: ReservedModelCollection,
    ): Promise<EncounterAcousticQualityReading> {
        if (encounter.getTotalDuration() <= 0) {
            return new EncounterAcousticQualityReading(new VoiceActivityTrace([]), null);
        }
        const probabilityTrack = await this.store.vadTrackRepository.findTrack(
            encounter.getUuid(),
            VadStep.MODEL_VERSION,
        );
        const reader = await this.instrumentation.heldReader.getReaderFor(
            encounter.getUuid(),
            this.getEncryptedPath(encounter),
            0,
        );

        return this.instrumentation.acousticQualityMeasurer.measure(
            encounter,
            reader,
            models.get<Vad>(Vad.CAPABILITY),
            probabilityTrack,
        );
    }

    private async readTurnCount(encounterId: string): Promise<number | null> {
        if (this.cachedEncounterId === encounterId && this.cachedOrderedTurns !== null) {
            return this.cachedOrderedTurns.length;
        }
        const encounter = await this.store.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            return null;
        }
        const transcription = await this.store.encounterRepository.findTranscription(encounter);
        if (transcription === null) {
            return null;
        }
        this.resetPassCacheForEncounter(encounterId);
        this.cachedOrderedTurns = ProsodyStep.sortTurns(transcription.getSpeechTurns());

        return this.cachedOrderedTurns.length;
    }

    private async readTurnSamples(encounter: Encounter, turn: SpeechTurn): Promise<Float32Array> {
        const startSample = Math.round(AudioFormat.getNbSamples(turn.startTime));
        const endSample = Math.round(AudioFormat.getNbSamples(turn.endTime));
        if (endSample <= startSample) {
            return new Float32Array(0); // a zero-duration turn carries no audio to measure
        }
        const reader = await this.instrumentation.heldReader.getReaderFor(
            encounter.getUuid(),
            this.getEncryptedPath(encounter),
            startSample,
        );

        return reader.read(startSample, endSample);
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.store.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The prosody step found no encounter ${encounterId}`);
        }

        return encounter;
    }

    private resetPassCacheForEncounter(encounterId: string): void {
        if (this.cachedEncounterId === encounterId) {
            return;
        }
        this.invalidatePassCache();
        this.cachedEncounterId = encounterId;
    }

    private static sortTurns(turns: readonly SpeechTurn[]): SpeechTurn[] {
        return [...turns].sort((first, second) => first.startTime - second.startTime || first.endTime - second.endTime);
    }
}

Container.register(
    ProsodyStep,
    () =>
        new ProsodyStep(
            new ProsodyRecordStore(
                Container.get(EncounterRepository),
                Container.get(TurnProsodyRecordRepository),
                Container.get(EncounterAcousticQualityRepository),
                Container.get(EncounterVadTrackRepository),
            ),
            new ProsodyInstrumentation(
                Container.get(RecordingReaderCache),
                Container.get(ModelConfigResolver),
                Container.get(SpeechTurnProsodyAnalyzer),
                Container.get(ProsodyTurnSelector),
                Container.get(EncounterAcousticQualityMeasurer),
                Container.get(DeviceModelReader),
            ),
            Container.get(AppLogger),
        ),
);
