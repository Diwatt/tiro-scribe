/**
 * ProsodyStep tests: ONE attributed turn per job over the raw decrypted PCM
 * (never normalized), patient turns on the full CREPE + DSP path, therapist
 * turns on the light RMS path, excluded turns reading nothing; the final job
 * streams the whole recording once for the encounter acoustic quality. A replay
 * updates both rows in place, and the edge cases (no turn, zero-duration turn,
 * missing audio, missing pitch config, aborted job) never persist a NaN nor a
 * partial measure.
 */

import { AudioFormat } from '@/Core/AudioFormat';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import { EncounterVadTrack } from '@/Entity/EncounterVadTrack';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { StepKey } from '@/Entity/Value/StepKey';
import { VadProbabilityTrack } from '@/Entity/Value/VadProbabilityTrack';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import { PipelineException } from '@/Exception';
import { Pitch, PitchConfig, PitchEstimate } from '@/InferenceModel/Pitch';
import { Vad } from '@/InferenceModel/Vad';
import type { ModelConfigResolver } from '@/InferenceModel';
import { PcmSampleConverter } from '@/Math';
import { RecordingReaderCache } from '@/Pipeline/Recording/RecordingReaderCache';
import { DeviceModelReader } from '@/Pipeline';
import { EncounterAcousticQualityMeasurer } from '@/Pipeline/Prosody/Quality/EncounterAcousticQualityMeasurer';
import { EncounterSignalToNoiseAnalyzer } from '@/Pipeline/Prosody/Quality/EncounterSignalToNoiseAnalyzer';
import { VoiceActivityTraceBuilder } from '@/Pipeline/Prosody/Quality/VoiceActivityTraceBuilder';
import { ProsodyMeasurePolicy } from '@/Pipeline/Prosody/Measure/Value/ProsodyMeasurePolicy';
import { ProsodyTurnSelector } from '@/Pipeline/Prosody/Reading/ProsodyTurnSelector';

import { HighFrequencyEnergyMeasurer } from '@/Pipeline/Prosody/SpeechTurn/HighFrequencyEnergyMeasurer';
import { VoicePeriodicityMeasurer } from '@/Pipeline/Prosody/SpeechTurn/VoicePeriodicityMeasurer';
import { SignalLevelMeasurer } from '@/Pipeline/Prosody/SpeechTurn/SignalLevelMeasurer';
import { SyllableCounter } from '@/Pipeline/Prosody/SpeechTurn/SyllableCounter';
import { SyllableFrameSequenceBuilder } from '@/Pipeline/Prosody/SpeechTurn/SyllableFrameSequenceBuilder';
import { ProsodyStep } from '@/Pipeline/Step/ProsodyStep';
import { ProsodyInstrumentation } from '@/Pipeline/Step/Value/ProsodyInstrumentation';
import { ProsodyRecordStore } from '@/Pipeline/Step/Value/ProsodyRecordStore';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { SpeechTurnProsodyAnalyzer } from '@/Pipeline/Prosody/SpeechTurn/SpeechTurnProsodyAnalyzer';
import { SpeechTurnProsodyMode } from '@/Pipeline/Prosody/SpeechTurn/Value/SpeechTurnProsodyMode';
import { WordBreaker } from '@/Pipeline/Collation/WordBreaker';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import type { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import type { TurnProsodyRecordRepository } from '@/Repository/TurnProsodyRecordRepository';
import type { AppLogger } from '@/Core/AppLogger';
import { TiroDsp } from 'tiro-dsp';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../../helpers/mikroOrm';
import { StepTestReader, StepTestVad } from './StepTestHarness';

const mockReader = { current: null as StepTestReader | null };

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> =>
            Promise.resolve(mockReader.current?.asReader() as DecryptedStreamReader),
        ),
    },
}));

jest.mock('tiro-dsp', () => ({
    TiroDsp: class {
        public async measureVoicePeriodicityDb(
            _samples: Float32Array,
            _sampleRateHz: number,
            hasVoicedFrame: boolean,
        ): Promise<number | null> {
            return hasVoicedFrame ? 12.5 : null;
        }

        public measureHighFrequencyEnergyRatioDb(
            _samples: Float32Array,
            _sampleRateHz: number,
            voicedFrames: readonly boolean[],
        ): number | null {
            return voicedFrames.some((isVoiced) => isVoiced) ? -20 : null;
        }
    },
}));

const SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;
const FRAME_SAMPLES = 160;
const TONE_HZ = 200;
const TONE_AMPLITUDE = 0.05;
const QUALITY_DURATION_MS = 8_000;
const SPEECH_AMPLITUDE = 0.5;
const NOISE_AMPLITUDE = 0.001;
const EXPECTED_SPEECH_LEVEL = 20 * Math.log10(SPEECH_AMPLITUDE / Math.SQRT2);
const EXPECTED_NOISE_FLOOR = 20 * Math.log10(NOISE_AMPLITUDE / Math.SQRT2);

const encodeSignal = (durationMs: number, amplitudeAtMs: (ms: number) => number): Uint8Array => {
    const nbSamples = Math.round(AudioFormat.getNbSamples(durationMs));
    const bytes = new Uint8Array(nbSamples * 2);
    const view = new DataView(bytes.buffer);
    for (let index = 0; index < nbSamples; index++) {
        const sample =
            amplitudeAtMs(AudioFormat.getDurationMs(index)) *
            32767 *
            Math.sin((2 * Math.PI * TONE_HZ * index) / SAMPLE_RATE_HZ);
        view.setInt16(index * 2, Math.round(sample), true);
    }

    return bytes;
};

const encodeTone = (nbSamples: number): Uint8Array => {
    const bytes = new Uint8Array(nbSamples * 2);
    const view = new DataView(bytes.buffer);
    for (let index = 0; index < nbSamples; index++) {
        const sample =
            TONE_AMPLITUDE * 32767 * Math.sin((2 * Math.PI * TONE_HZ * index) / SAMPLE_RATE_HZ);
        view.setInt16(index * 2, Math.round(sample), true);
    }

    return bytes;
};

const STREAM_BYTES = encodeTone(Math.round(AudioFormat.getNbSamples(2_000)));
const STREAM_CHUNKS = [STREAM_BYTES];

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

/** A pitch model that measures a pure tone by its zero crossings. */
class TonePitch {
    public readonly frameLengths: number[] = [];

    public getConfig(): PitchConfig {
        return new PitchConfig(SAMPLE_RATE_HZ, FRAME_SAMPLES, 360, 20, 32.7, 0.5);
    }

    public async run(frame: Float32Array): Promise<PitchEstimate> {
        this.frameLengths.push(frame.length);
        const hz = this.getHz(frame);

        return new PitchEstimate(hz, hz > 0 ? 0.9 : 0);
    }

    public getReservedModels(vad: Vad): ReservedModelCollection {
        return ReservedModelCollection.create(
            new Map<string, unknown>([
                [Pitch.CAPABILITY, this as unknown as Pitch],
                [Vad.CAPABILITY, vad],
            ]),
        );
    }

    private getHz(frame: Float32Array): number {
        let nbTransitions = 0;
        let lastSign = 0;
        for (let index = 0; index < frame.length; index++) {
            const sample = frame[index] as number;
            if (Math.abs(sample) < 1e-6) {
                continue;
            }
            const sign = sample > 0 ? 1 : -1;
            if (lastSign !== 0 && sign !== lastSign) {
                nbTransitions += 1;
            }
            lastSign = sign;
        }
        if (nbTransitions === 0) {
            return 0;
        }

        return ((nbTransitions + 1) / 2) * (SAMPLE_RATE_HZ / frame.length);
    }
}

const makeTurn = (
    id: string,
    startTime: number,
    endTime: number,
    text: string,
    speakerLabel: string,
    segmentIndex = 0,
    speakerConfidence = 1,
): SpeechTurn => new SpeechTurn(id, startTime, endTime, text, 0.9, new SpeakerAttribution(speakerLabel, speakerConfidence), new AsrOrigin('fr', segmentIndex));

const makeModelConfigResolver = (
    config: { id: string; version: string } | null = { id: 'crepe-tiny', version: '1.0.0' },
): ModelConfigResolver & { findInstalled: jest.Mock } =>
    ({ findInstalled: jest.fn(async () => config) }) as unknown as ModelConfigResolver & { findInstalled: jest.Mock };

describe('ProsodyStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let metricsRepository: TurnProsodyRecordRepository;
    let acousticQualityRepository: EncounterAcousticQualityRepository;
    let vadTrackRepository: EncounterVadTrackRepository;
    let encounterRepository: EncounterRepository;
    let pitch: TonePitch;
    let vad: StepTestVad;
    let logger: AppLogger;

    const buildStep = (resolver: ModelConfigResolver = makeModelConfigResolver()): ProsodyStep => {
        const signalLevelMeasurer = new SignalLevelMeasurer();
        const dsp = new TiroDsp();

        return new ProsodyStep(
            new ProsodyRecordStore(
                encounterRepository,
                metricsRepository,
                acousticQualityRepository,
                vadTrackRepository,
            ),
            new ProsodyInstrumentation(
                new RecordingReaderCache(new PcmSampleConverter()),
                resolver,
                new SpeechTurnProsodyAnalyzer(
                    new WordBreaker(),
                    new SyllableFrameSequenceBuilder(signalLevelMeasurer),
                    new SyllableCounter(),
                    signalLevelMeasurer,
                    new HighFrequencyEnergyMeasurer(dsp),
                    new VoicePeriodicityMeasurer(dsp),
                ),
                new ProsodyTurnSelector(ProsodyMeasurePolicy.default()),
                new EncounterAcousticQualityMeasurer(
                    new VoiceActivityTraceBuilder(),
                    new EncounterSignalToNoiseAnalyzer(signalLevelMeasurer),
                ),
                new DeviceModelReader(),
            ),
            logger,
        );
    };

    const runTurn = async (step: ProsodyStep, cursor: number, signal: AbortSignal = new AbortController().signal): Promise<number> =>
        step.runJob(
            encounter.getUuid(),
            cursor,
            new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
            pitch.getReservedModels(vad.asVad()),
            signal,
        );

    const persistTranscription = async (turns: readonly SpeechTurn[]): Promise<void> => {
        await orm.em.persist(new Transcription({ encounterId: encounter.getUuid(), speechTurns: [...turns] }));
        await orm.em.flush();
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const therapist = new Therapist({});
        await orm.em.persist(therapist);
        encounter = new Encounter({
            encryptedAudioPaths: ['/audio/encounter.dat'],
            therapistId: therapist.uuid,
            languageTag: 'fr',
            totalDuration: 2_000,
        });
        await orm.em.persist(encounter);
        await orm.em.flush();

        metricsRepository = orm.em.getRepository(TurnProsodyRecord) as unknown as TurnProsodyRecordRepository;
        acousticQualityRepository = orm.em.getRepository(EncounterAcousticQuality) as unknown as EncounterAcousticQualityRepository;
        vadTrackRepository = orm.em.getRepository(EncounterVadTrack) as unknown as EncounterVadTrackRepository;
        encounterRepository = orm.em.getRepository(Encounter) as unknown as EncounterRepository;
        pitch = new TonePitch();
        vad = new StepTestVad([]);
        logger = makeLogger();
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(STREAM_CHUNKS);
            mockReader.current = reader;

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('measures the raw PCM of a patient turn and persists the three measure groups with the model identity', async () => {
        const turn = makeTurn('turn-1', 0, 1_000, 'un deux trois', 'patient', 0);
        await persistTranscription([turn]);
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);

        const row = await metricsRepository.findForTurn(encounter.getUuid(), 'turn-1');
        expect(row?.getSpeakerLabel()).toBe('patient');
        expect(row?.getSegmentIndex()).toBe(0);
        expect(row?.getStartTime()).toBe(0);
        expect(row?.getEndTime()).toBe(1_000);
        expect(row?.getNbFrames()).toBe(Math.floor((SAMPLE_RATE_HZ * 1_000) / 1_000 / FRAME_SAMPLES));
        expect(row?.getVoicedRatio()).toBe(1);
        expect(row?.getMedianPitchHz()).toBeCloseTo(TONE_HZ, 1);
        expect(row?.getPitchDispersionSemitones()).toBeCloseTo(0, 1);
        expect(row?.getPitchHistogram()).toHaveLength(77);
        expect(row?.getPitchHistogram()?.reduce((total, count) => total + count, 0)).toBe(row?.getNbFrames());
        // raw level: the quiet tone keeps its own -29 dBFS, the ASR normalizer never touched it
        expect(row?.getAverageIntensityDbfs()).toBeCloseTo(20 * Math.log10(TONE_AMPLITUDE / Math.SQRT2), 1);
        expect(row?.getIntensityDispersionDb()).toBeCloseTo(0, 1);
        expect(row?.getSpeakingRateWordsPerMinute()).toBe(180);
        expect(row?.getNbSyllables()).toBe(0);
        expect(row?.getHighFrequencyEnergyRatioDb()).toBeLessThan(-10);
        expect(row?.getVoicePeriodicityDb()).not.toBeNull();
        expect(row?.getModelName()).toBe('crepe-tiny');
        expect(row?.getModelVersion()).toBe('1.0.0');
        expect(row?.getDspVersion()).toBe(ProsodyStep.DSP_VERSION);
    });

    it('persists the acoustic syllable count of the modulated turn audio', async () => {
        const modulated = encodeSignal(2_000, (ms) => {
            const frame = Math.floor(ms / 10);
            return [10, 11, 30, 31, 50, 51, 70, 71].includes(frame) ? 0.5 : 0.01;
        });
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader([modulated]);
            mockReader.current = reader;

            return Promise.resolve(reader.asReader());
        });
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'un deux', 'patient', 0)]);
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);

        const row = await metricsRepository.findForTurn(encounter.getUuid(), 'turn-1');
        expect(row?.getNbSyllables()).toBe(4);
    });

    it('walks the turns in reading order whatever the stored order', async () => {
        await persistTranscription([
            makeTurn('turn-late', 1_000, 2_000, 'oui', 'patient', 1),
            makeTurn('turn-early', 0, 1_000, 'un deux trois quatre cinq six', 'patient', 0),
        ]);
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);
        expect(await runTurn(step, 1)).toBe(2);

        const rows = await metricsRepository.findByEncounter(encounter.getUuid());
        expect(rows.map((row) => row.getTurnId())).toEqual(['turn-early', 'turn-late']);
        expect(rows[0]?.getSpeakerLabel()).toBe('patient');
        expect(rows[1]?.getSpeakerLabel()).toBe('patient');
        expect(rows[1]?.getSpeakingRateWordsPerMinute()).toBe(60);
    });

    it('updates the turn row in place on a replay instead of stacking a second one', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'un deux trois', 'patient', 0)]);
        const step = buildStep();

        await runTurn(step, 0);
        await runTurn(step, 0);

        expect(await metricsRepository.countForEncounter(encounter.getUuid())).toBe(1);
    });

    it('persists zeroed measures for a patient turn shorter than one CREPE frame, without any NaN', async () => {
        await persistTranscription([makeTurn('turn-short', 0, 5, 'oui', 'patient', 0)]);
        const step = buildStep();

        await runTurn(step, 0);

        const row = await metricsRepository.findForTurn(encounter.getUuid(), 'turn-short');
        expect(row?.getNbFrames()).toBe(0);
        expect(row?.getMedianPitchHz()).toBe(0);
        expect(row?.getPitchDispersionSemitones()).toBe(0);
        expect(row?.getAverageIntensityDbfs()).toBe(0);
        expect(row?.getIntensityDispersionDb()).toBe(0);
        expect(Number.isFinite(row?.getSpeakingRateWordsPerMinute() ?? Number.NaN)).toBe(true);
        expect(row?.getPitchHistogram()).toHaveLength(77);
        expect(row?.getPitchHistogram()?.reduce((total, count) => total + count, 0)).toBe(0);
    });

    it('measures only the RMS level of a retained therapist turn without CREPE or the heavy DSP stages', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'therapist', 0)]);
        const periodicitySpy = jest.spyOn(VoicePeriodicityMeasurer.prototype, 'getVoicePeriodicityDb');
        const highFrequencySpy = jest.spyOn(HighFrequencyEnergyMeasurer.prototype, 'getHighFrequencyEnergyRatioDb');
        const syllableSpy = jest.spyOn(SyllableFrameSequenceBuilder.prototype, 'build');
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);

        const row = await metricsRepository.findForTurn(encounter.getUuid(), 'turn-1');
        expect(pitch.frameLengths).toEqual([]);
        expect(periodicitySpy).not.toHaveBeenCalled();
        expect(highFrequencySpy).not.toHaveBeenCalled();
        expect(syllableSpy).not.toHaveBeenCalled();
        expect(row?.getNbFrames()).toBe(0);
        expect(row?.getVoicedRatio()).toBe(0);
        expect(row?.getAverageIntensityDbfs()).toBeCloseTo(20 * Math.log10(TONE_AMPLITUDE / Math.SQRT2), 1);
        expect(row?.getIntensityDispersionDb()).toBeCloseTo(0, 1);
        expect(row?.getMedianPitchHz()).toBe(0);
        expect(row?.getPitchDispersionSemitones()).toBe(0);
        expect(row?.getSpeakingRateWordsPerMinute()).toBe(0);
        expect(row?.getNbSyllables()).toBeNull();
        expect(row?.getPitchHistogram()).toBeNull();
        expect(row?.getHighFrequencyEnergyRatioDb()).toBeNull();
        expect(row?.getVoicePeriodicityDb()).toBeNull();
        expect(row?.getModelName()).toBe('');
        expect(row?.getModelVersion()).toBe('');
        expect(row?.getDspVersion()).toBe(ProsodyStep.DSP_VERSION);
        const measuredCall = (logger.debug as jest.Mock).mock.calls.find(
            ([message]) => message === '[ProsodyStep] turn measured',
        );
        expect(measuredCall?.[1]).toEqual(
            expect.objectContaining({
                mode: SpeechTurnProsodyMode.RmsOnly,
                speakerLabel: 'therapist',
                nbFrames: 15,
                voicedRatio: 0,
            }),
        );
    });

    it('skips an excluded turn without reading audio or DSP and still advances the cursor', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'patient', 0, 0.8)]);
        const analyzeSpy = jest.spyOn(SpeechTurnProsodyAnalyzer.prototype, 'analyze');
        const intensitySpy = jest.spyOn(SpeechTurnProsodyAnalyzer.prototype, 'measureIntensity');
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);

        expect(SecureRecorder.openDecryptedStream).not.toHaveBeenCalled();
        expect(pitch.frameLengths).toEqual([]);
        expect(analyzeSpy).not.toHaveBeenCalled();
        expect(intensitySpy).not.toHaveBeenCalled();
        expect(await metricsRepository.countForEncounter(encounter.getUuid())).toBe(0);
    });

    it('skips a zero-duration turn and persists nothing', async () => {
        await persistTranscription([makeTurn('turn-empty', 500, 500, 'oui', 'therapist', 0)]);
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);

        expect(await metricsRepository.findForTurn(encounter.getUuid(), 'turn-empty')).toBeNull();
        expect(await metricsRepository.countForEncounter(encounter.getUuid())).toBe(0);
        expect(SecureRecorder.openDecryptedStream).not.toHaveBeenCalled();
    });

    it('logs the substage timings and routing mode of a measured patient turn', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'un deux', 'patient', 0)]);
        const step = buildStep();

        await runTurn(step, 0);

        const measuredCall = (logger.debug as jest.Mock).mock.calls.find(
            ([message]) => message === '[ProsodyStep] turn measured',
        );
        expect(measuredCall?.[1]).toEqual(
            expect.objectContaining({
                mode: SpeechTurnProsodyMode.Full,
                speakerLabel: 'patient',
                nbFrames: 100,
                voicedRatio: 1,
                crepeMs: expect.any(Number),
                periodicityMs: expect.any(Number),
                highFrequencyMs: expect.any(Number),
                syllablesMs: expect.any(Number),
                otherMs: expect.any(Number),
                elapsedMs: expect.any(Number),
            }),
        );
    });

    it('never resolves the pitch config on a pass with no retained patient turn', async () => {
        await persistTranscription([
            makeTurn('therapist-1', 0, 1_000, 'oui', 'therapist', 0),
            makeTurn('doubtful', 1_000, 2_000, 'oui', 'patient', 1, 0.8),
        ]);
        const resolver = makeModelConfigResolver();
        const step = buildStep(resolver);

        expect(await runTurn(step, 0)).toBe(1);
        expect(await runTurn(step, 1)).toBe(2);

        expect(resolver.findInstalled).not.toHaveBeenCalled();
        expect(pitch.frameLengths).toEqual([]);
    });

    it('resolves the sorted turns and the pitch model config once per encounter pass', async () => {
        await persistTranscription([
            makeTurn('patient-1', 0, 1_000, 'un deux', 'patient', 0),
            makeTurn('patient-2', 1_000, 2_000, 'trois quatre', 'patient', 1),
        ]);
        const resolver = makeModelConfigResolver();
        const transcriptionSpy = jest.spyOn(encounterRepository, 'findTranscription');
        const step = buildStep(resolver);

        expect(await runTurn(step, 0)).toBe(1);
        expect(await runTurn(step, 1)).toBe(2);

        expect(resolver.findInstalled).toHaveBeenCalledTimes(1);
        expect(transcriptionSpy).toHaveBeenCalledTimes(1);
    });

    it('invalidates the pass cache on release so the next pass reloads config and turns', async () => {
        await persistTranscription([makeTurn('patient-1', 0, 1_000, 'un deux', 'patient', 0)]);
        const resolver = makeModelConfigResolver();
        const step = buildStep(resolver);

        expect(await runTurn(step, 0)).toBe(1);
        await step.releaseResources();
        expect(await runTurn(step, 0)).toBe(1);

        expect(resolver.findInstalled).toHaveBeenCalledTimes(2);
    });

    it('reads the transcription once across the isJobReady calls of one pass and invalidates on release and clear', async () => {
        await persistTranscription([
            makeTurn('patient-1', 0, 1_000, 'un deux', 'patient', 0),
            makeTurn('patient-2', 1_000, 2_000, 'trois quatre', 'patient', 1),
        ]);
        const transcriptionSpy = jest.spyOn(encounterRepository, 'findTranscription');
        const step = buildStep();

        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(await step.isJobReady(encounter.getUuid(), 1)).toBe(true);
        expect(await step.isJobReady(encounter.getUuid(), 2)).toBe(true);
        expect(transcriptionSpy).toHaveBeenCalledTimes(1);

        await step.releaseResources();
        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(transcriptionSpy).toHaveBeenCalledTimes(2);

        await step.clearOutput(encounter.getUuid());
        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(transcriptionSpy).toHaveBeenCalledTimes(3);
    });

    it('reloads the turn count when the isJobReady pass moves to another encounter', async () => {
        await persistTranscription([makeTurn('patient-1', 0, 1_000, 'un deux', 'patient', 0)]);
        const secondEncounter = new Encounter({
            encryptedAudioPaths: ['/audio/encounter.dat'],
            therapistId: encounter.therapistId,
            languageTag: 'fr',
            totalDuration: 2_000,
        });
        await orm.em.persist(secondEncounter);
        await orm.em.persist(
            new Transcription({
                encounterId: secondEncounter.getUuid(),
                speechTurns: [
                    makeTurn('second-1', 0, 1_000, 'trois', 'patient', 0),
                    makeTurn('second-2', 1_000, 2_000, 'quatre', 'patient', 1),
                ],
            }),
        );
        await orm.em.flush();
        const transcriptionSpy = jest.spyOn(encounterRepository, 'findTranscription');
        const step = buildStep();

        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(await step.isJobReady(secondEncounter.getUuid(), 1)).toBe(true);
        expect(await step.isJobReady(secondEncounter.getUuid(), 2)).toBe(true);
        expect(await step.isJobReady(secondEncounter.getUuid(), 3)).toBe(false);
        expect(transcriptionSpy).toHaveBeenCalledTimes(2);
    });

    it('invalidates the pass cache when the encounter changes', async () => {
        await persistTranscription([makeTurn('patient-1', 0, 1_000, 'un deux', 'patient', 0)]);
        const secondEncounter = new Encounter({
            encryptedAudioPaths: ['/audio/encounter.dat'],
            therapistId: encounter.therapistId,
            languageTag: 'fr',
            totalDuration: 2_000,
        });
        await orm.em.persist(secondEncounter);
        await orm.em.persist(
            new Transcription({
                encounterId: secondEncounter.getUuid(),
                speechTurns: [makeTurn('patient-2', 0, 1_000, 'trois', 'patient', 0)],
            }),
        );
        await orm.em.flush();
        const resolver = makeModelConfigResolver();
        const step = buildStep(resolver);

        expect(await runTurn(step, 0)).toBe(1);
        expect(
            await step.runJob(
                secondEncounter.getUuid(),
                0,
                new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
                pitch.getReservedModels(vad.asVad()),
                new AbortController().signal,
            ),
        ).toBe(1);

        expect(resolver.findInstalled).toHaveBeenCalledTimes(2);
    });

    it('retries the pitch config resolution after a missing model error', async () => {
        await persistTranscription([makeTurn('patient-1', 0, 1_000, 'un deux', 'patient', 0)]);
        const resolver = makeModelConfigResolver(null);
        const step = buildStep(resolver);

        await expect(runTurn(step, 0)).rejects.toThrow(PipelineException);
        await expect(runTurn(step, 0)).rejects.toThrow(PipelineException);

        expect(resolver.findInstalled).toHaveBeenCalledTimes(2);
    });

    it('streams the encounter quality in the final job, builds the trace and persists signal-to-noise, levels and device model', async () => {
        encounter.setTotalDuration(QUALITY_DURATION_MS);
        const nbFrames = Math.floor(QUALITY_DURATION_MS / 32);
        vad = new StepTestVad(
            Array.from({ length: nbFrames }, (_, index) => {
                const frameStartMs = index * 32;

                return frameStartMs >= 1_000 && frameStartMs < 3_000 ? 0.9 : 0.1;
            }),
        );
        await persistTranscription([]);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() =>
            Promise.resolve(
                new StepTestReader([
                    encodeSignal(QUALITY_DURATION_MS, (ms) =>
                        ms >= 1_000 && ms <= 3_000 ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE,
                    ),
                ]).asReader(),
            ),
        );
        const getReaderSpy = jest.spyOn(RecordingReaderCache.prototype, 'getReaderFor');
        const step = buildStep();

        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(await runTurn(step, 0)).toBe(1);

        expect(vad.run).toHaveBeenCalledTimes(nbFrames);
        expect(getReaderSpy).toHaveBeenCalledTimes(1);
        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledTimes(1);
        const quality = await acousticQualityRepository.findByEncounter(encounter.getUuid());
        expect(quality?.getSpeechLevelDbfs()).toBeCloseTo(EXPECTED_SPEECH_LEVEL, 1);
        expect(quality?.getNoiseFloorDbfs()).toBeCloseTo(EXPECTED_NOISE_FLOOR, 1);
        expect(quality?.getSignalToNoiseDb()).toBeCloseTo(EXPECTED_SPEECH_LEVEL - EXPECTED_NOISE_FLOOR, 1);
        expect(quality?.getVoiceActivityIntervals()).toEqual([[1_024, 3_008]]);
        expect(quality?.getDeviceModel()).toBe('iPhone14');
        expect(quality?.getDspVersion()).toBe(ProsodyStep.DSP_VERSION);
        expect(await step.isJobReady(encounter.getUuid(), 1)).toBe(false);
        expect(await step.hasPersistedOutput(encounter.getUuid())).toBe(true);

        expect(await runTurn(step, 0)).toBe(1);
        const replayed = await acousticQualityRepository.findByEncounter(encounter.getUuid());
        expect(replayed?.getUuid()).toBe(quality?.getUuid());
    });

    it('replays the persisted vad track in the final job without running Silero again', async () => {
        encounter.setTotalDuration(QUALITY_DURATION_MS);
        const nbFrames = Math.floor(QUALITY_DURATION_MS / 32);
        const probabilities = Float32Array.from(
            Array.from({ length: nbFrames }, (_, index) => {
                const frameStartMs = index * 32;

                return frameStartMs >= 1_000 && frameStartMs < 3_000 ? 0.9 : 0.1;
            }),
        );
        vad = new StepTestVad(Array.from(probabilities));
        await persistTranscription([]);
        await vadTrackRepository.save(encounter.getUuid(), VadStep.MODEL_VERSION, new VadProbabilityTrack(probabilities));
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() =>
            Promise.resolve(
                new StepTestReader([
                    encodeSignal(QUALITY_DURATION_MS, (ms) =>
                        ms >= 1_000 && ms <= 3_000 ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE,
                    ),
                ]).asReader(),
            ),
        );
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);

        expect(vad.run).not.toHaveBeenCalled();
        expect(vad.reset).not.toHaveBeenCalled();
        const quality = await acousticQualityRepository.findByEncounter(encounter.getUuid());
        expect(quality?.getSpeechLevelDbfs()).toBeCloseTo(EXPECTED_SPEECH_LEVEL, 1);
        expect(quality?.getNoiseFloorDbfs()).toBeCloseTo(EXPECTED_NOISE_FLOOR, 1);
        expect(quality?.getSignalToNoiseDb()).toBeCloseTo(EXPECTED_SPEECH_LEVEL - EXPECTED_NOISE_FLOOR, 1);
        expect(quality?.getVoiceActivityIntervals()).toEqual([[1_024, 3_008]]);
        expect(quality?.getDspVersion()).toBe(ProsodyStep.DSP_VERSION);
    });

    it('persists an empty acoustic quality for an encounter with zero turn and silent vad', async () => {
        await persistTranscription([]);
        const getReaderSpy = jest.spyOn(RecordingReaderCache.prototype, 'getReaderFor');
        const step = buildStep();

        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(await runTurn(step, 0)).toBe(1);

        const quality = await acousticQualityRepository.findByEncounter(encounter.getUuid());
        expect(quality?.getSignalToNoiseDb()).toBeNull();
        expect(quality?.getSpeechLevelDbfs()).toBeNull();
        expect(quality?.getNoiseFloorDbfs()).toBeNull();
        expect(quality?.getVoiceActivityIntervals()).toEqual([]);
        expect(quality?.getDeviceModel()).toBe('iPhone14');
        expect(getReaderSpy).toHaveBeenCalledTimes(1);
        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledTimes(1);
        expect(await step.isJobReady(encounter.getUuid(), 1)).toBe(false);
    });

    it('reports no job ready without a transcription or past the last job', async () => {
        const step = buildStep();
        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(false);

        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'therapist', 0)]);
        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(await step.isJobReady(encounter.getUuid(), 1)).toBe(true);
        expect(await step.isJobReady(encounter.getUuid(), 2)).toBe(false);
        expect(await step.isJobReady('missing-encounter', 0)).toBe(false);
    });

    it('returns the cursor unchanged when the job comes past the last turn', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'therapist', 0)]);
        const step = buildStep();

        expect(await runTurn(step, 5)).toBe(5);
        expect(await metricsRepository.countForEncounter(encounter.getUuid())).toBe(0);
        expect(await acousticQualityRepository.findByEncounter(encounter.getUuid())).toBeNull();
    });

    it('persists nothing and keeps the cursor when the signal is already aborted', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'therapist', 0)]);
        const controller = new AbortController();
        controller.abort();
        const step = buildStep();

        expect(await runTurn(step, 0, controller.signal)).toBe(0);
        expect(await metricsRepository.countForEncounter(encounter.getUuid())).toBe(0);
    });

    it('fails explicitly when the encounter carries no encrypted audio path', async () => {
        const encounterWithoutAudio = new Encounter({
            encryptedAudioPaths: [],
            therapistId: encounter.therapistId,
            languageTag: 'fr',
        });
        await orm.em.persist(encounterWithoutAudio);
        await orm.em.persist(
            new Transcription({
                encounterId: encounterWithoutAudio.getUuid(),
                speechTurns: [makeTurn('turn-1', 0, 1_000, 'oui', 'therapist', 0)],
            }),
        );
        await orm.em.flush();
        const step = buildStep();

        await expect(
            step.runJob(
                encounterWithoutAudio.getUuid(),
                0,
                new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
                pitch.getReservedModels(vad.asVad()),
                new AbortController().signal,
            ),
        ).rejects.toThrow(PipelineException);
        expect(
            await metricsRepository.countForEncounter(encounterWithoutAudio.getUuid()),
        ).toBe(0);
    });

    it('fails explicitly when no pitch model is installed for the reserved job', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'patient', 0)]);
        const step = buildStep(makeModelConfigResolver(null));

        await expect(runTurn(step, 0)).rejects.toThrow(PipelineException);
        expect(await metricsRepository.countForEncounter(encounter.getUuid())).toBe(0);
    });

    it('reports its output once a turn or the quality is measured and clears every row on invalidation', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'patient', 0)]);
        const step = buildStep();
        expect(await step.hasPersistedOutput(encounter.getUuid())).toBe(false);

        await runTurn(step, 0);
        expect(await step.hasPersistedOutput(encounter.getUuid())).toBe(true);

        await step.clearOutput(encounter.getUuid());
        expect(await step.hasPersistedOutput(encounter.getUuid())).toBe(false);

        await runTurn(step, 1);
        expect(await step.hasPersistedOutput(encounter.getUuid())).toBe(true);
        expect(await acousticQualityRepository.findByEncounter(encounter.getUuid())).not.toBeNull();
        await step.clearOutput(encounter.getUuid());
        expect(await acousticQualityRepository.findByEncounter(encounter.getUuid())).toBeNull();
    });

    it('declares itself enabled, audio-bound, starting from cursor zero and keyed on the turn index', async () => {
        const step = buildStep();

        expect(step.key).toBe(StepKey.Prosody);
        expect(step.dependsOn).toEqual([StepKey.SpeakerAttribution]);
        expect(step.isAudioRequired).toBe(true);
        expect(step.isEnabledFor()).toBe(true);
        expect(ProsodyStep.MODEL_VERSION).toBe('prosody@2.0.0');
        expect(ProsodyStep.DSP_VERSION).toBe('prosody-dsp@2.2.0');
        expect(step.supersededVersions).toEqual([]);
        expect(await step.getPersistedCursor(encounter)).toBe(0);
        await expect(step.releaseResources()).resolves.toBeUndefined();
    });
});
