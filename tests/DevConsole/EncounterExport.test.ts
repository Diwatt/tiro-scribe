import { File } from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { EncounterExport } from '@/DevConsole/Export/EncounterExport';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTrackStatement } from '@/Entity/SpeechTrackStatement';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import {
    CollatedTranscript,
    CollatedTurn,
    Track,
    TrackMode,
    TrackSignal,
    TurnAgreement,
    VariantReading,
    WordVariant,
} from '@/Pipeline';
import type { EncounterCollator } from '@/Pipeline/Collation/EncounterCollator';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';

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
    getPromptVersion: () => '2',
    getBlocks: () => [null, null, null],
    getThemes: () => ['sommeil', 'famille'],
    getFacts: () => [
        { text: 'Dort mal depuis un mois', turnId: 'turn-b', startTime: 1_200, endTime: 3_400, speakerLabel: 'patient' },
    ],
});

const REFERENCE = 'asr-whisper-large-v3-turbo-int8';

const collatedOf = (): CollatedTranscript =>
    new CollatedTranscript(
        [
            new CollatedTurn(
                't1',
                0,
                1200,
                'Bonjour le monde',
                [],
                [new VariantReading('monde', [new WordVariant('soda', 'mondes')])],
                'patient',
                0.9,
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
): EncounterExport =>
    new EncounterExport(
        { findByEncounter: jest.fn(async (id: string) => phrases[id] ?? []) } as unknown as SpokenPhraseRepository,
        { findByEncounter: jest.fn(async (id: string) => statements[id] ?? []) } as unknown as SpeechTrackStatementRepository,
        { collate: jest.fn(async () => collated) } as unknown as EncounterCollator,
        { findEncounterSummary: jest.fn(async () => summary) } as unknown as EncounterRepository,
        { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger,
    );

const payloadOf = (file: WrittenFile): Record<string, unknown> => JSON.parse(file.content as string) as Record<string, unknown>;

describe(EncounterExport, () => {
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
        expect(payload.format).toBe(EncounterExport.FORMAT);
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
        expect(entries[0].summary).toBeNull();
    });

    it('writes the persisted summary with its resolved facts', async () => {
        const exporter = makeExporter({}, {}, null, makeSummary());

        await exporter.exportFor([makeEncounter('encounter-1')]);

        const entries = payloadOf(writtenFiles()[0]).encounters as Array<Record<string, unknown>>;
        expect(entries[0].summary).toEqual({
            isComplete: true,
            modelName: 'gemma-4-e2b',
            modelVersion: '8da4w',
            promptVersion: '2',
            nbBlocks: 3,
            themes: ['sommeil', 'famille'],
            facts: [
                {
                    text: 'Dort mal depuis un mois',
                    turnId: 'turn-b',
                    startTime: 1_200,
                    endTime: 3_400,
                    speakerLabel: 'patient',
                },
            ],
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
});
