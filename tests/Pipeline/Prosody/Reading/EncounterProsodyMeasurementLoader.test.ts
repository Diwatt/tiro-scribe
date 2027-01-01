/**
 * EncounterProsodyMeasurementLoader tests: the loader gathers the encounter's
 * prosody rows, its CURRENT speech turns and the persisted voice activity
 * trace, and hands them to the reader. An encounter with no transcription
 * reads as a reading with no patient turn, never an error; a legacy quality
 * row without trace reads as no trace.
 */

import { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import {
    ArticulationRateAnalyzer,
    EncounterMeasure,
    EncounterProsodyMeasurer,
    EncounterProsodyMeasurementLoader,
    EncounterTimelineMeasurer,
    PitchTurnSelector,
    ProsodyMeasureAggregator,
    ProsodyMeasureKind,
    ProsodyMeasurePolicy,
    ProsodyStep,
    ProsodyTrackSetBuilder,
    ProsodyTurnMatcher,
    ProsodyTurnSelector,
    MeasureSynthesis,
    RejectedMeasureFinder,
    ResponseDelayAnalyzer,
    SpeechTurnMerger,
    TurnPreparation,
    VoiceRegisterClassifier,
    VoicedCoverageMeasurer,
} from '@/Pipeline';
import type { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TurnProsodyRecordRepository } from '@/Repository/TurnProsodyRecordRepository';

const encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', patientId: 'patient-1', totalDuration: 5_000 });

const makeLoader = (
    turns: readonly SpeechTurn[] | null,
    voiceActivityIntervals: number[][] | null = [[0, 2_000], [4_300, 5_000]],
): {
    loader: EncounterProsodyMeasurementLoader;
    findByEncounter: jest.Mock;
    findTranscription: jest.Mock;
    findQuality: jest.Mock;
} => {
    const rows = [
        new TurnProsodyRecord({
            encounterId: 'encounter-1',
            turnId: 'patient-1',
            startTime: 0,
            endTime: 5_000,
            nbFrames: 1_200,
            voicedRatio: 0.9,
            medianPitchHz: 200,
            pitchDispersionSemitones: 2,
            averageIntensityDbfs: -25,
            intensityDispersionDb: 3,
            speakingRateWordsPerMinute: 120,
            modelName: 'crepe-tiny',
            modelVersion: '1.0.0',
            dspVersion: ProsodyStep.DSP_VERSION,
        }),
    ];
    const findByEncounter = jest.fn(async () => rows);
    const findTranscription = jest.fn(async () =>
        turns === null ? null : { getSpeechTurns: (): SpeechTurn[] => [...turns] },
    );
    const findQuality = jest.fn(async () =>
        new EncounterAcousticQuality({
            encounterId: 'encounter-1',
            deviceModel: 'Pixel 10a',
            voiceActivityIntervals,
        }),
    );

    return {
        loader: new EncounterProsodyMeasurementLoader(
            { findTranscription } as unknown as EncounterRepository,
            { findByEncounter } as unknown as TurnProsodyRecordRepository,
            { findByEncounter: findQuality } as unknown as EncounterAcousticQualityRepository,
            (() => {
                const policy = ProsodyMeasurePolicy.default();

                return new EncounterProsodyMeasurer(
                    new TurnPreparation(
                        new ProsodyTurnSelector(policy),
                        new SpeechTurnMerger(),
                        new ProsodyTurnMatcher(),
                        new PitchTurnSelector(policy),
                    ),
                    new EncounterMeasure(
                        new ArticulationRateAnalyzer(policy),
                        new ResponseDelayAnalyzer(),
                        new EncounterTimelineMeasurer(),
                        new VoicedCoverageMeasurer(policy),
                    ),
                    new MeasureSynthesis(
                        new ProsodyMeasureAggregator(policy),
                        new RejectedMeasureFinder(policy),
                        new ProsodyTrackSetBuilder(policy),
                        new VoiceRegisterClassifier(policy),
                    ),
                );
            })(),
        ),
        findByEncounter,
        findTranscription,
        findQuality,
    };
};

describe('EncounterProsodyMeasurementLoader', () => {
    it('measures the encounter from its rows, current turns and voice activity trace', async () => {
        const turns = [new SpeechTurn('patient-1', 0, 5_000, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0))];
        const { loader, findByEncounter, findTranscription, findQuality } = makeLoader(turns);

        const reading = await loader.load(encounter);

        expect(findByEncounter).toHaveBeenCalledWith('encounter-1');
        expect(findTranscription).toHaveBeenCalledWith(encounter);
        expect(findQuality).toHaveBeenCalledWith('encounter-1');
        expect(reading.getValue(ProsodyMeasureKind.MedianPitch)).toBe(200);
        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBe(12);
        expect(reading.getValue(ProsodyMeasureKind.TurnLength)).toBe(5);
        expect(reading.turnCoverage.hasSufficientVoicedCoverage).toBe(true);
        expect(reading.provenance.deviceModel).toBe('Pixel 10a');
        expect(reading.provenance.signalToNoiseDb).toBeNull();
    });

    it('reads a legacy quality row without trace as no trace', async () => {
        const turns = [new SpeechTurn('patient-1', 0, 5_000, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0))];
        const { loader } = makeLoader(turns, null);

        const reading = await loader.load(encounter);

        expect(reading.getValue(ProsodyMeasureKind.MedianPitch)).toBe(200);
        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.PauseRatio)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.ArticulationRate)).toBeNull();
    });

    it('reads an encounter without transcription as a reading without patient turn', async () => {
        const { loader } = makeLoader(null);

        const reading = await loader.load(encounter);

        expect(reading.turnCoverage.nbPatientTurns).toBe(0);
        expect(reading.aggregate.values.size).toBe(0);
        expect(reading.turnCoverage.hasSufficientVoicedCoverage).toBe(false);
    });
});
