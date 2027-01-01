import { SpeechStatement, SpeechWord } from 'on-device-speech';
import { File } from 'expo-file-system';
import { Container } from '@/Core/Container';
import { EncounterAcousticQuality, SpeechTurn } from '@/Entity';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import type { AppLogger } from '@/Core/AppLogger';
import { EncounterExporter } from '@/DevConsole/Export/EncounterExporter';
import { EncounterProsodyExporter } from '@/DevConsole/Export/EncounterProsodyExporter';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTrackStatement } from '@/Entity/SpeechTrackStatement';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import {
    CollatedTranscript,
    CollatedTurn,
    CollationRequest,
    Track,
    TrackMode,
    TrackSignal,
    TranscriptCollator,
    ProsodyMeasureKind,
    ReferenceTurn,
    RejectedMeasure,
    RejectedMeasureKind,
    ResponseDelaySummary,
    TranscriptDoubtFinder,
    TurnAgreement,
    VariantReading,
    WordVariant,
} from '@/Pipeline';
import type { EncounterProsodyMeasurement, EncounterProsodyMeasurer } from '@/Pipeline';
import type { EncounterCollator } from '@/Pipeline/Collation/EncounterCollator';
import type { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import type { TurnProsodyRecordRepository } from '@/Repository/TurnProsodyRecordRepository';

interface WrittenFile {
    readonly uri: string;
    readonly content: string | Uint8Array;
}

jest.mock('expo-file-system', () => {
    class MockFile {
        public static readonly written: WrittenFile[] = [];
        public readonly uri: string;
        public readonly parentDirectory = { create: jest.fn() };

        public constructor(uri: string) {
            this.uri = uri;
        }

        public async write(content: string | Uint8Array): Promise<void> {
            MockFile.written.push({ uri: this.uri, content });
        }
    }

    return {
        File: MockFile,
        Paths: { document: { uri: 'file:///data/user/0/com.tiroscribe.app/files/' } },
    };
});

const writtenFiles = (): WrittenFile[] => (File as unknown as { written: WrittenFile[] }).written;

const makeEncounter = (uuid: string): Encounter =>
    ({
        getUuid: () => uuid,
        getStatus: () => 'toprocess',
        getTotalDuration: () => 12_000,
        getLanguageTag: () => 'fr-FR',
        getLiveVadCoveredMs: () => 8_000,
    }) as unknown as Encounter;

const makePhrase = (startMs: number, endMs: number): SpokenPhrase =>
    ({
        getStartMs: () => startMs,
        getEndMs: () => endMs,
        getModelVersion: () => 'vad-1',
    }) as unknown as SpokenPhrase;

const makeStatement = (sourceId: string, mode: string, originMs: number, startMs: number, endMs: number): SpeechTrackStatement =>
    ({
        getSourceId: () => sourceId,
        getMode: () => mode,
        getOriginMs: () => originMs,
        getStartMs: () => startMs,
        getEndMs: () => endMs,
        getText: () => 'bonjour',
        getWords: () => [null, null],
    }) as unknown as SpeechTrackStatement;

type Rows = Record<string, readonly unknown[]>;

const makeSummary = (): Record<string, unknown> => ({
    isSummarized: () => true,
    getModelName: () => 'gemma-4-e2b',
    getModelVersion: () => '8da4w',
    getPromptVersion: () => '5',
    getBlocks: () => [null, null, null],
    getText: () => 'Dort mal depuis un mois.\n\nCraint l\'abandon.',
});

const REFERENCE = 'asr-whisper-large-v3-turbo-int8';

const collatedOf = (): CollatedTranscript =>
    new CollatedTranscript(
        [
            new CollatedTurn(
                new ReferenceTurn('t1', 0, 1200, 'Bonjour le monde', 'patient', 0.9),
                [],
                [new VariantReading('monde', [new WordVariant('soda', 'mondes')])],
                [new TrackSignal('soda', TurnAgreement.Divergent, 1, 0.8)],
            ),
        ],
        REFERENCE,
        [new Track('soda', TrackMode.Partial, [])],
        'fr-FR',
    );

const makeExporter = (
    phrases: Rows,
    statements: Rows,
    collated: CollatedTranscript | null = null,
    summary: Record<string, unknown> | null = null,
    prosody: Rows = {},
    qualities: Record<string, EncounterAcousticQuality> = {},
    speechTurns: readonly SpeechTurn[] = [],
    prosodyFacts: EncounterProsodyMeasurement | null = null,
    isProsodyReadingFailing = false,
): EncounterExporter => {
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;

    return new EncounterExporter(
        { findByEncounter: jest.fn(async (id: string) => phrases[id] ?? []) } as unknown as SpokenPhraseRepository,
        { findByEncounter: jest.fn(async (id: string) => statements[id] ?? []) } as unknown as SpeechTrackStatementRepository,
        { collate: jest.fn(async () => collated) } as unknown as EncounterCollator,
        new TranscriptDoubtFinder(),
        {
            findEncounterSummary: jest.fn(async () => summary),
            findTranscription: jest.fn(async () => ({ getSpeechTurns: () => speechTurns })),
        } as unknown as EncounterRepository,
        new EncounterProsodyExporter(
            { findByEncounter: jest.fn(async (id: string) => prosody[id] ?? []) } as unknown as TurnProsodyRecordRepository,
            {
                findByEncounter: jest.fn(async (id: string) => qualities[id] ?? null),
            } as unknown as EncounterAcousticQualityRepository,
            {
                read: jest.fn(() => {
                    if (isProsodyReadingFailing) {
                        throw new Error('reading failed');
                    }

                    return prosodyFacts;
                }),
            } as unknown as EncounterProsodyMeasurer,
            logger,
        ),
        logger,
    );
};

const makeProsodyRow = (
    turnId: string,
    speakerLabel: string,
    values: {
        nbFrames: number;
        voicedRatio: number;
        medianPitchHz: number;
        averageIntensityDbfs: number;
        speakingRateWordsPerMinute: number;
        nbSyllables?: number | null;
        pitchHistogram?: number[] | null;
    },
): TurnProsodyRecord =>
    new TurnProsodyRecord({
        encounterId: 'encounter-1',
        turnId,
        segmentIndex: 0,
        speakerLabel,
        startTime: 0,
        endTime: 2_000,
        nbFrames: values.nbFrames,
        voicedRatio: values.voicedRatio,
        medianPitchHz: values.medianPitchHz,
        pitchDispersionSemitones: 1.5,
        averageIntensityDbfs: values.averageIntensityDbfs,
        intensityDispersionDb: 2.5,
        speakingRateWordsPerMinute: values.speakingRateWordsPerMinute,
        nbSyllables: values.nbSyllables ?? null,
        pitchHistogram: values.pitchHistogram ?? null,
        modelName: 'crepe-tiny',
        modelVersion: '1.0.0',
        dspVersion: 'prosody-dsp@1.0.0',
    });

const payloadOf = (file: WrittenFile): Record<string, unknown> => JSON.parse(file.content as string) as Record<string, unknown>;

describe(EncounterExporter, () => {
    beforeEach(() => {
        writtenFiles().length = 0;
    });

    it('writes one encounter phrase map and speech-track statements to its own file', async () => {
        const exporter = makeExporter(
            { 'encounter-1': [makePhrase(0, 500), makePhrase(500, 1200)] },
            { 'encounter-1': [makeStatement('speech-transcriber', 'partial', 1000, 0, 800)] },
        );

        const result = await exporter.exportFor([makeEncounter('encounter-1')]);

        expect(result.nbEncounters).toBe(1);
        expect(result.nbPhrases).toBe(2);
        expect(result.nbStatements).toBe(1);
        expect(result.filePath).toBe(
            '/data/user/0/com.tiroscribe.app/files/exports/encounter-export-encounter-1.json',
        );
        expect(writtenFiles()).toHaveLength(1);
        expect(writtenFiles()[0].uri).toBe(
            'file:///data/user/0/com.tiroscribe.app/files/exports/encounter-export-encounter-1.json',
        );
        const payload = payloadOf(writtenFiles()[0]);
        expect(payload.format).toBe(EncounterExporter.FORMAT);
        const entries = payload.encounters as Array<Record<string, unknown>>;
        expect(entries).toHaveLength(1);
        expect(entries[0].encounter).toEqual({
            uuid: 'encounter-1',
            status: 'toprocess',
            totalDurationMs: 12_000,
            languageTag: 'fr-FR',
            liveVadCoveredMs: 8_000,
        });
        expect(entries[0].spokenPhrases).toEqual([
            { startMs: 0, endMs: 500, modelVersion: 'vad-1' },
            { startMs: 500, endMs: 1200, modelVersion: 'vad-1' },
        ]);
        expect(entries[0].speechTrackStatements).toEqual([
            { sourceId: 'speech-transcriber', mode: 'partial', originMs: 1000, startMs: 0, endMs: 800, text: 'bonjour', nbWords: 2 },
        ]);
    });

    it('writes every encounter into one timestamped file', async () => {
        const exporter = makeExporter({ 'encounter-1': [makePhrase(0, 10)], 'encounter-2': [makePhrase(0, 20)] }, {});

        const result = await exporter.exportFor([makeEncounter('encounter-1'), makeEncounter('encounter-2')]);

        expect(result.nbEncounters).toBe(2);
        expect(result.nbPhrases).toBe(2);
        expect(result.filePath).toContain('/exports/encounter-export-2-encounters-');
        expect((payloadOf(writtenFiles()[0]).encounters as unknown[]).length).toBe(2);
    });

    it('counts zero rows when the repositories hold none', async () => {
        const exporter = makeExporter({}, {});

        const result = await exporter.exportFor([makeEncounter('encounter-1')]);

        expect(result.nbPhrases).toBe(0);
        expect(result.nbStatements).toBe(0);
        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        expect(entries[0].spokenPhrases).toEqual([]);
        expect(entries[0].speechTrackStatements).toEqual([]);
        expect(entries[0].collation).toBeNull();
        expect(entries[0].witness).toEqual({
            hasSignals: false,
            nbMissedSpeech: 0,
            nbUncertainTurns: 0,
            signals: [],
        });
        expect(entries[0].summary).toBeNull();
    });

    it('writes the persisted summary with its text', async () => {
        const exporter = makeExporter({}, {}, null, makeSummary());

        await exporter.exportFor([makeEncounter('encounter-1')]);

        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        expect(entries[0].summary).toEqual({
            isComplete: true,
            modelName: 'gemma-4-e2b',
            modelVersion: '8da4w',
            promptVersion: '5',
            nbBlocks: 3,
            text: 'Dort mal depuis un mois.\n\nCraint l\'abandon.',
        });
    });

    it('writes the collation section with the arbitration delta', async () => {
        const exporter = makeExporter({}, {}, collatedOf());

        await exporter.exportFor([makeEncounter('encounter-1')]);

        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        const collation = entries[0].collation as Record<string, unknown>;
        expect(collation.referenceSourceId).toBe(REFERENCE);
        expect(collation.locale).toBe('fr-FR');
        expect(collation.tracks).toEqual([{ sourceId: 'soda', mode: TrackMode.Partial }]);
        expect(collation.counts).toEqual({ agreed: 0, divergent: 1, referenceOnly: 0 });
        expect(collation.turns).toEqual([
            expect.objectContaining({
                id: 't1',
                agreement: TurnAgreement.Divergent,
                speakerLabel: 'patient',
                nbWords: 0,
            }),
        ]);
        expect(collation.deltaText as string).toContain(`collation reference=${REFERENCE}`);
    });

    it('writes the witness signals raised over the collated transcript', async () => {
        const wordsOf = (text: string, startMs: number): SpeechWord[] =>
            text.split(' ').map((word, index) => new SpeechWord(word, startMs + index * 300, startMs + index * 300 + 300, 1));
        const collated = Container.get(TranscriptCollator).collate(
            new CollationRequest(
                [new SpeechTurn('t1', 0, 2_000, 'je dors tres mal la nuit', 0.9)],
                REFERENCE,
                [
                    new Track('speech', TrackMode.Complete, [
                        new SpeechStatement('le chat mange tout le jour', 0, 2_000, wordsOf('le chat mange tout le jour', 0)),
                        new SpeechStatement('il parle de son travail', 5_000, 6_600, wordsOf('il parle de son travail', 5_000)),
                    ]),
                ],
                'fr-FR',
            ),
        );
        const exporter = makeExporter({}, {}, collated);

        await exporter.exportFor([makeEncounter('encounter-1')]);

        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        expect(entries[0].witness).toEqual({
            hasSignals: true,
            nbMissedSpeech: 1,
            nbUncertainTurns: 1,
            signals: [
                {
                    kind: 'missed-speech',
                    reason: 'track-speech-without-reference',
                    startTime: 5_000,
                    endTime: 6_600,
                    turnId: null,
                    sourceId: 'speech',
                    divergence: null,
                    confidence: 1,
                },
                {
                    kind: 'uncertain-turn',
                    reason: 'strong-divergence',
                    startTime: 0,
                    endTime: 2_000,
                    turnId: 't1',
                    sourceId: 'speech',
                    divergence: 1,
                    confidence: 1,
                },
            ],
        });
    });

    it('writes the prosody measures per turn and their aggregates per speaker', async () => {
        const measureValues = new Map<ProsodyMeasureKind, number>([
            [ProsodyMeasureKind.MedianPitch, 200],
            [ProsodyMeasureKind.PitchVariability, 3.1],
            [ProsodyMeasureKind.PitchRangeSemitones, 12.4],
            [ProsodyMeasureKind.IntensityVariability, 5.5],
            [ProsodyMeasureKind.RelativeIntensity, Number.NaN],
            [ProsodyMeasureKind.ArticulationRate, 3.4],
            [ProsodyMeasureKind.PauseRatio, 12.5],
            [ProsodyMeasureKind.MedianPauseDuration, 0.42],
            [ProsodyMeasureKind.LongPauses, 0.8],
            [ProsodyMeasureKind.TurnLength, 9.5],
            [ProsodyMeasureKind.TalkTime, 81],
            [ProsodyMeasureKind.ResponseDelay, 0.48],
        ]);
        const prosodyFacts = {
            values: measureValues,
            rejected: [
                new RejectedMeasure(RejectedMeasureKind.Pitch, 999, 1200),
                new RejectedMeasure(RejectedMeasureKind.Pause, 45000),
            ],
            aggregate: { responseDelay: new ResponseDelaySummary(480, 1900, 7), values: measureValues },
            turnCoverage: { nbExcludedTurns: 2 },
            getValue: (kind: ProsodyMeasureKind) => measureValues.get(kind) ?? null,
        } as unknown as EncounterProsodyMeasurement;
        const exporter = makeExporter({}, {}, null, null, {
            'encounter-1': [
                makeProsodyRow('t1', 'patient', {
                    nbFrames: 30,
                    voicedRatio: 0.8,
                    medianPitchHz: 180,
                    averageIntensityDbfs: -26,
                    speakingRateWordsPerMinute: 120,
                    nbSyllables: 18,
                    pitchHistogram: [1, 2, 4],
                }),
                makeProsodyRow('t2', 'patient', {
                    nbFrames: 30,
                    voicedRatio: 1,
                    medianPitchHz: 220,
                    averageIntensityDbfs: -24,
                    speakingRateWordsPerMinute: 140,
                    nbSyllables: 22,
                }),
                makeProsodyRow('t3', 'therapist', {
                    nbFrames: 0,
                    voicedRatio: 0,
                    medianPitchHz: 0,
                    averageIntensityDbfs: 0,
                    speakingRateWordsPerMinute: 0,
                }),
            ],
        }, {
            'encounter-1': new EncounterAcousticQuality({
                encounterId: 'encounter-1',
                signalToNoiseDb: 18.5,
                speechLevelDbfs: -24,
                noiseFloorDbfs: -42.5,
                voiceActivityIntervals: [[0, 1000], [2000, 3500]],
                deviceModel: 'Pixel 10a',
            }),
        }, [], prosodyFacts);

        await exporter.exportFor([makeEncounter('encounter-1')]);

        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        expect(entries[0].prosody).toEqual({
            nbMeasuredTurns: 3,
            modelName: 'crepe-tiny',
            modelVersion: '1.0.0',
            dspVersion: 'prosody-dsp@1.0.0',
            quality: {
                signalToNoiseDb: 18.5,
                speechLevelDbfs: -24,
                noiseFloorDbfs: -42.5,
                deviceModel: 'Pixel 10a',
                nbVoiceActivityIntervals: 2,
            },
            measures: {
                medianPitch: 200,
                pitchVariability: 3.1,
                pitchRangeSemitones: 12.4,
                intensityVariability: 5.5,
                relativeIntensity: null,
                articulationRate: 3.4,
                pauseRatio: 12.5,
                medianPauseDuration: 0.42,
                longPauses: 0.8,
                turnLength: 9.5,
                talkTime: 81,
                responseDelay: 0.48,
                responseDelayP90: 1.9,
                responseDelayNbSamples: 7,
            },
            rejectedMeasures: [
                { kind: 'pitch', value: 999, durationMs: 1200 },
                { kind: 'pause', value: 45000, durationMs: 0 },
            ],
            nbExcludedTurns: 2,
            bySpeaker: {
                patient: {
                    nbTurns: 2,
                    medianPitchHz: 200,
                    averageIntensityDbfs: -25,
                    speakingRateWordsPerMinute: 130,
                    averageVoicedRatio: 0.9,
                },
                therapist: {
                    nbTurns: 1,
                    medianPitchHz: null,
                    averageIntensityDbfs: null,
                    speakingRateWordsPerMinute: null,
                    averageVoicedRatio: 0,
                },
            },
            turns: [
                {
                    turnId: 't1',
                    segmentIndex: 0,
                    speakerLabel: 'patient',
                    startTime: 0,
                    endTime: 2_000,
                    nbFrames: 30,
                    voicedRatio: 0.8,
                    medianPitchHz: 180,
                    pitchDispersionSemitones: 1.5,
                    averageIntensityDbfs: -26,
                    intensityDispersionDb: 2.5,
                    speakingRateWordsPerMinute: 120,
                    nbSyllables: 18,
                    hasPitchHistogram: true,
                },
                expect.objectContaining({ turnId: 't2', medianPitchHz: 220, hasPitchHistogram: false }),
                expect.objectContaining({ turnId: 't3', nbFrames: 0, medianPitchHz: 0 }),
            ],
        });
    });

    it('writes an empty prosody block when the encounter was never measured', async () => {
        const exporter = makeExporter({}, {});

        await exporter.exportFor([makeEncounter('encounter-1')]);

        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        expect(entries[0].prosody).toEqual({
            nbMeasuredTurns: 0,
            modelName: null,
            modelVersion: null,
            dspVersion: null,
            quality: {
                signalToNoiseDb: null,
                speechLevelDbfs: null,
                noiseFloorDbfs: null,
                deviceModel: null,
                nbVoiceActivityIntervals: 0,
            },
            measures: {
                medianPitch: null,
                pitchVariability: null,
                pitchRangeSemitones: null,
                intensityVariability: null,
                relativeIntensity: null,
                articulationRate: null,
                pauseRatio: null,
                medianPauseDuration: null,
                longPauses: null,
                turnLength: null,
                talkTime: null,
                responseDelay: null,
                responseDelayP90: null,
                responseDelayNbSamples: null,
            },
            rejectedMeasures: [],
            nbExcludedTurns: 0,
            bySpeaker: {},
            turns: [],
        });
    });

    it('writes empty measures when the prosody reading fails', async () => {
        const exporter = makeExporter({}, {}, null, null, {
            'encounter-1': [
                makeProsodyRow('t1', 'patient', {
                    nbFrames: 30,
                    voicedRatio: 0.8,
                    medianPitchHz: 180,
                    averageIntensityDbfs: -26,
                    speakingRateWordsPerMinute: 120,
                }),
            ],
        }, {}, [], null, true);

        await exporter.exportFor([makeEncounter('encounter-1')]);

        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        const prosody = entries[0].prosody as Record<string, unknown>;
        const measures = prosody.measures as Record<string, unknown>;

        expect(measures.articulationRate).toBeNull();
        expect(measures.responseDelayNbSamples).toBeNull();
        expect(prosody.rejectedMeasures).toEqual([]);
        expect(prosody.nbExcludedTurns).toBe(0);
        expect(prosody.nbMeasuredTurns).toBe(1);
    });

    it('writes an empty witness block when no native track is present', async () => {
        const exporter = makeExporter({}, {}, new CollatedTranscript([], REFERENCE, [], 'fr-FR'));

        await exporter.exportFor([makeEncounter('encounter-1')]);

        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        expect(entries[0].witness).toEqual({
            hasSignals: false,
            nbMissedSpeech: 0,
            nbUncertainTurns: 0,
            signals: [],
        });
    });
});
