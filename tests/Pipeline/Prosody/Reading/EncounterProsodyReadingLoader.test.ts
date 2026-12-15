/**
 * EncounterProsodyReadingLoader tests: the loader gathers the encounter's prosody
 * rows, its CURRENT speech turns and its vad phrase map, and hands them to the
 * analyzer. An encounter with no transcription reads as a reading with no
 * patient turn, never an error.
 */

import { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import {
    ArticulationRateAnalyzer,
    EncounterProsodyReader,
    EncounterProsodyReadingLoader,
    PitchTurnSelector,
    ProsodyMeasureAggregator,
    ProsodyMeasureKind,
    ProsodyMeasurePolicy,
    ProsodyTrackBuilder,
    ProsodyTurnSelector,
    RejectedMeasureFinder,
    SpeechActMerger,
    SpeechActPhraseLinker,
    TurnPauseFinder,
} from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';

const encounter = new Encounter({ uuid: 'encounter-1', patientId: 'patient-1', totalDuration: 5_000 });

const makeLoader = (
    turns: readonly SpeechTurn[] | null,
): {
    loader: EncounterProsodyReadingLoader;
    findByEncounter: jest.Mock;
    findTranscription: jest.Mock;
} => {
    const rows = [
        new TurnProsodyMetrics({
            encounterId: 'encounter-1',
            turnId: 'patient-1',
            startTime: 0,
            endTime: 5_000,
            nbFrames: 48,
            voicedRatio: 0.9,
            medianPitchHz: 200,
            pitchDispersionSemitones: 2,
            averageIntensityDbfs: -25,
            intensityDispersionDb: 3,
            speakingRateWordsPerMinute: 120,
            modelName: 'crepe-tiny',
            modelVersion: '1.0.0',
            dspVersion: 'prosody-dsp@1.0.0',
        }),
    ];
    const findByEncounter = jest.fn(async () => rows);
    const findTranscription = jest.fn(async () =>
        turns === null ? null : { getSpeechTurns: (): SpeechTurn[] => [...turns] },
    );

    return {
        loader: new EncounterProsodyReadingLoader(
            { findTranscription } as unknown as EncounterRepository,
            { findByEncounter } as unknown as TurnProsodyMetricsRepository,
            {
                findByEncounter: jest.fn(async () => [SpokenPhrase.create('encounter-1', 0, 2_000, 'silero-vad@5'), SpokenPhrase.create('encounter-1', 4_300, 5_000, 'silero-vad@5')]),
            } as unknown as SpokenPhraseRepository,
            (() => {
                const policy = ProsodyMeasurePolicy.default();

                return new EncounterProsodyReader(
                    new TurnPauseFinder(),
                    new ProsodyTurnSelector(policy),
                    new SpeechActMerger(),
                    new SpeechActPhraseLinker(),
                    new PitchTurnSelector(policy),
                    new ArticulationRateAnalyzer(policy),
                    policy,
                    new ProsodyMeasureAggregator(policy),
                    new RejectedMeasureFinder(policy),
                    new ProsodyTrackBuilder(policy),
                );
            })(),
        ),
        findByEncounter,
        findTranscription,
    };
};

describe('EncounterProsodyReadingLoader', () => {
    it('measures the encounter from its rows, current turns and phrase map', async () => {
        const turns = [new SpeechTurn('patient-1', 0, 5_000, 'texte', 'patient', 0.9, 'fr', 1)];
        const { loader, findByEncounter, findTranscription } = makeLoader(turns);

        const reading = await loader.read(encounter);

        expect(findByEncounter).toHaveBeenCalledWith('encounter-1');
        expect(findTranscription).toHaveBeenCalledWith(encounter);
        expect(reading.getValueOf(ProsodyMeasureKind.MedianPitch)).toBe(200);
        expect(reading.getValueOf(ProsodyMeasureKind.LongPauses)).toBe(12);
        expect(reading.getValueOf(ProsodyMeasureKind.TurnLength)).toBe(5);
        expect(reading.hasSufficientVoicedCoverage).toBe(true);
    });

    it('reads an encounter without transcription as a reading without patient turn', async () => {
        const { loader } = makeLoader(null);

        const reading = await loader.read(encounter);

        expect(reading.nbPatientTurns).toBe(0);
        expect(reading.values.size).toBe(0);
        expect(reading.hasSufficientVoicedCoverage).toBe(false);
    });
});
