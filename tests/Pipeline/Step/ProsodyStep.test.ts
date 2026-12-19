/**
 * ProsodyStep tests: ONE attributed turn per job over the raw decrypted PCM
 * (never normalized), the three J5 measure groups are persisted per turn with the
 * model identity and the DSP version, the final job streams the whole
 * recording for the encounter acoustic quality, a replay updates both rows in
 * place, and the edge cases (no turn, zero-duration turn, missing audio,
 * missing pitch config, aborted job) never persist a NaN nor a partial measure.
 */

import { AudioFormat } from '@/Core/AudioFormat';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/StepKey';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { PipelineException } from '@/Exception';
import { Pitch, PitchConfig, PitchEstimate } from '@/InferenceModel/Pitch';
import { Vad } from '@/InferenceModel/Vad';
import type { ModelConfigResolver } from '@/InferenceModel';
import { PcmSampleConverter } from '@/Math';
import { RecordingReaderCache } from '@/Pipeline/Recording/RecordingReaderCache';
import { DeviceModelReader } from '@/Service';
import { EncounterSignalToNoiseAnalyzer } from '@/Pipeline/Prosody/Quality/EncounterSignalToNoiseAnalyzer';
import { VoiceActivityTraceBuilder } from '@/Pipeline/Prosody/Quality/VoiceActivityTraceBuilder';

import { HighFrequencyEnergyMeasurer } from '@/Pipeline/Prosody/SpeechTurn/HighFrequencyEnergyMeasurer';
import { VoicePeriodicityMeasurer } from '@/Pipeline/Prosody/SpeechTurn/VoicePeriodicityMeasurer';
import { SignalLevelMeasurer } from '@/Pipeline/Prosody/SpeechTurn/SignalLevelMeasurer';
import { SyllableCounter } from '@/Pipeline/Prosody/SpeechTurn/SyllableCounter';
import { SyllableFrameSequenceBuilder } from '@/Pipeline/Prosody/SpeechTurn/SyllableFrameSequenceBuilder';
import { ProsodyStep } from '@/Pipeline/Step/ProsodyStep';
import { SpeechTurnProsodyAnalyzer } from '@/Pipeline/Prosody/SpeechTurn/SpeechTurnProsodyAnalyzer';
import { WordBreaker } from '@/Pipeline/Collation/WordBreaker';
import { ReservedModels } from '@/Pipeline/ModelLoading/Value/ReservedModels';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import type { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';
import type { AppLogger } from '@/Core/AppLogger';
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
    const nbSamples = Math.round(AudioFormat.getNbSamplesOf(durationMs));
    const bytes = new Uint8Array(nbSamples * 2);
    const view = new DataView(bytes.buffer);
    for (let index = 0; index < nbSamples; index++) {
        const sample =
            amplitudeAtMs(AudioFormat.getDurationMsOf(index)) *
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

const STREAM_BYTES = encodeTone(Math.round(AudioFormat.getNbSamplesOf(2_000)));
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
        const hz = this.getHzOf(frame);

        return new PitchEstimate(hz, hz > 0 ? 0.9 : 0);
    }

    public getReservedModels(vad: Vad): ReservedModels {
        return ReservedModels.create(
            new Map<string, unknown>([
                [Pitch.CAPABILITY, this as unknown as Pitch],
                [Vad.CAPABILITY, vad],
            ]),
        );
    }

    private getHzOf(frame: Float32Array): number {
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
): SpeechTurn => new SpeechTurn(id, startTime, endTime, text, speakerLabel, 0.9, 'fr', 0.8, segmentIndex);

const makeModelConfigResolver = (config: { id: string; version: string } | null = { id: 'crepe-tiny', version: '1.0.0' }): ModelConfigResolver =>
    ({ findInstalled: jest.fn(async () => config) }) as unknown as ModelConfigResolver;

describe('ProsodyStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let metricsRepository: TurnProsodyMetricsRepository;
    let acousticQualityRepository: EncounterAcousticQualityRepository;
    let encounterRepository: EncounterRepository;
    let pitch: TonePitch;
    let vad: StepTestVad;
    let logger: AppLogger;

    const buildStep = (resolver: ModelConfigResolver = makeModelConfigResolver()): ProsodyStep =>
        new ProsodyStep(
            new RecordingReaderCache(new PcmSampleConverter()),
            metricsRepository,
            acousticQualityRepository,
            encounterRepository,
            resolver,
            new SpeechTurnProsodyAnalyzer(
                new WordBreaker(),
                new SyllableFrameSequenceBuilder(new SignalLevelMeasurer()),
                new SyllableCounter(),
                new SignalLevelMeasurer(),
                new HighFrequencyEnergyMeasurer(),
                new VoicePeriodicityMeasurer(),
            ),
            new EncounterSignalToNoiseAnalyzer(new SignalLevelMeasurer()),
            new VoiceActivityTraceBuilder(),
            new DeviceModelReader(),
            logger,
        );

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

        metricsRepository = orm.em.getRepository(TurnProsodyMetrics) as unknown as TurnProsodyMetricsRepository;
        acousticQualityRepository = orm.em.getRepository(EncounterAcousticQuality) as unknown as EncounterAcousticQualityRepository;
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

    it('measures the raw PCM of the turn and persists the three measure groups with the model identity', async () => {
        const turn = makeTurn('turn-1', 0, 1_000, 'un deux trois', SpeechTurn.THERAPIST_SPEAKER_LABEL, 0);
        await persistTranscription([turn]);
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);

        const row = await metricsRepository.findForTurn(encounter.getUuid(), 'turn-1');
        expect(row?.getSpeakerLabel()).toBe(SpeechTurn.THERAPIST_SPEAKER_LABEL);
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
            makeTurn('turn-late', 1_000, 2_000, 'oui', 'therapist', 1),
            makeTurn('turn-early', 0, 1_000, 'un deux trois quatre cinq six', 'patient', 0),
        ]);
        const step = buildStep();

        expect(await runTurn(step, 0)).toBe(1);
        expect(await runTurn(step, 1)).toBe(2);

        const rows = await metricsRepository.findByEncounter(encounter.getUuid());
        expect(rows.map((row) => row.getTurnId())).toEqual(['turn-early', 'turn-late']);
        expect(rows[0]?.getSpeakerLabel()).toBe('patient');
        expect(rows[1]?.getSpeakerLabel()).toBe('therapist');
        expect(rows[1]?.getSpeakingRateWordsPerMinute()).toBe(60);
    });

    it('updates the turn row in place on a replay instead of stacking a second one', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'un deux trois', 'therapist', 0)]);
        const step = buildStep();

        await runTurn(step, 0);
        await runTurn(step, 0);

        expect(await metricsRepository.countForEncounter(encounter.getUuid())).toBe(1);
    });

    it('persists zeroed measures for a turn shorter than one CREPE frame, without any NaN', async () => {
        await persistTranscription([makeTurn('turn-short', 0, 5, 'oui', 'therapist', 0)]);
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

    it('persists zeroed measures for a zero-duration turn without reading the audio', async () => {
        await persistTranscription([makeTurn('turn-empty', 500, 500, 'oui', 'therapist', 0)]);
        const step = buildStep();

        await runTurn(step, 0);

        const row = await metricsRepository.findForTurn(encounter.getUuid(), 'turn-empty');
        expect(row?.getNbFrames()).toBe(0);
        expect(row?.getSpeakingRateWordsPerMinute()).toBe(0);
        expect(SecureRecorder.openDecryptedStream).not.toHaveBeenCalled();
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
        const step = buildStep();

        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(await runTurn(step, 0)).toBe(1);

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

    it('persists an empty acoustic quality for an encounter with zero turn and silent vad', async () => {
        await persistTranscription([]);
        const step = buildStep();

        expect(await step.isJobReady(encounter.getUuid(), 0)).toBe(true);
        expect(await runTurn(step, 0)).toBe(1);

        const quality = await acousticQualityRepository.findByEncounter(encounter.getUuid());
        expect(quality?.getSignalToNoiseDb()).toBeNull();
        expect(quality?.getSpeechLevelDbfs()).toBeNull();
        expect(quality?.getNoiseFloorDbfs()).toBeNull();
        expect(quality?.getVoiceActivityIntervals()).toEqual([]);
        expect(quality?.getDeviceModel()).toBe('iPhone14');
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
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'therapist', 0)]);
        const step = buildStep(makeModelConfigResolver(null));

        await expect(runTurn(step, 0)).rejects.toThrow(PipelineException);
        expect(await metricsRepository.countForEncounter(encounter.getUuid())).toBe(0);
    });

    it('reports its output once a turn or the quality is measured and clears every row on invalidation', async () => {
        await persistTranscription([makeTurn('turn-1', 0, 1_000, 'oui', 'therapist', 0)]);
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
        expect(await step.getPersistedCursorOf(encounter)).toBe(0);
        await expect(step.releaseResources()).resolves.toBeUndefined();
    });
});
