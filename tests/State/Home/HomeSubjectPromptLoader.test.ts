jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import { Encounter, EncounterSummary, Patient, SpeechTurn, Transcription } from '@/Entity';
import { Localization } from '@/Localization';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterPreviewFormatter } from '@/ViewData/Encounter/EncounterPreviewFormatter';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { PatientFormatter } from '@/ViewData/Patient/PatientFormatter';
import { HomeSubjectPromptKind } from '@/State/Home/Value/HomeSubjectPromptKind';
import { HomeSubjectPromptLoader } from '@/State/Home/HomeSubjectPromptLoader';

dayjs.extend(utc);

const localization = new Localization();
const patientFormatter = new PatientFormatter(
    localization,
    new EncounterScreenFormatter(localization, new TurnTimingResolver()),
);
const previewFormatter = new EncounterPreviewFormatter(localization, patientFormatter);
const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;

const CONFIRMED_FIRST = new Patient({
    uuid: 'patient-first',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
    displayRank: 1,
    isConfirmed: true,
});
const PROVISIONAL = new Patient({
    uuid: 'patient-provisional',
    createdAt: dayjs.utc('2026-02-01T10:00:00Z'),
    displayRank: 2,
    isConfirmed: false,
});

const makeSummary = (encounterId: string, text: string, isComplete = true): EncounterSummary =>
    new EncounterSummary({ encounterId, text, isComplete });

interface LoaderOptions {
    patients?: readonly Patient[];
    encountersNewestFirst?: readonly Encounter[];
    encounterByPatient?: readonly Encounter[];
    summaries?: Readonly<Record<string, EncounterSummary | null>>;
    transcriptions?: Readonly<Record<string, Transcription | null>>;
    failing?: boolean;
}

const makeLoader = (options: LoaderOptions = {}): HomeSubjectPromptLoader => {
    const patients = options.patients ?? [];
    const encountersNewestFirst = options.encountersNewestFirst ?? [];
    const encounterByPatient = options.encounterByPatient ?? [];
    const summaries = options.summaries ?? {};
    const transcriptions = options.transcriptions ?? {};
    const fail = async (): Promise<never> => {
        throw new Error('read failed');
    };
    const repository = {
        findAllNewestFirst: options.failing === true ? jest.fn(fail) : jest.fn(async () => [...encountersNewestFirst]),
        findByPatient: options.failing === true ? jest.fn(fail) : jest.fn(async () => [...encounterByPatient]),
        findEncounterSummary:
            options.failing === true
                ? jest.fn(fail)
                : jest.fn(async (uuid: string) => summaries[uuid] ?? null),
        findTranscription:
            options.failing === true
                ? jest.fn(fail)
                : jest.fn(async (encounter: Encounter) => transcriptions[encounter.getUuid()] ?? null),
    } as unknown as EncounterRepository;
    const patientRepository = {
        findAllInCreationOrder:
            options.failing === true ? jest.fn(fail) : jest.fn(async () => [...patients]),
    } as unknown as PatientRepository;

    return new HomeSubjectPromptLoader(repository, patientRepository, previewFormatter, patientFormatter, logger);
};

const makeEncounter = (uuid: string, patientId: string | null, createdAt: string, suggestedPatientId: string | null = null) =>
    new Encounter({ therapistId: 'therapist-1',
        uuid,
        patientId,
        createdAt: dayjs.utc(createdAt),
        suggestedPatientId,
    });

describe('HomeSubjectPromptLoader', () => {
    it('shows the newest provisional voice with its summary opening line and date', async () => {
        const encounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [encounter],
            summaries: { 'enc-prov': makeSummary('enc-prov', 'The first line.\nMore detail.\n\nSecond paragraph.') },
        });

        const prompt = await loader.load();

        expect(prompt?.kind).toBe(HomeSubjectPromptKind.NewVoice);
        expect(prompt?.encounterId).toBe('enc-prov');
        expect(prompt?.dateLabel).toBe(previewFormatter.getPreviewDate(encounter.getCreatedAt()));
        expect(prompt?.excerpt).toBe('The first line.');
        expect(prompt?.closestPatientName).toBeNull();
    });

    it('falls back to the transcript opening words while the summary is not complete', async () => {
        const encounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const loader = makeLoader({
            patients: [PROVISIONAL],
            encountersNewestFirst: [encounter],
            summaries: { 'enc-prov': makeSummary('enc-prov', 'Partial summary.', false) },
            transcriptions: {
                'enc-prov': new Transcription({
                    encounterId: 'enc-prov',
                    speechTurns: [new SpeechTurn('turn-0', 0, 1_200, 'Opening words.', 'patient', 0.9)],
                }),
            },
        });

        const prompt = await loader.load();

        expect(prompt?.excerpt).toBe('Opening words.');
    });

    it('keeps an empty excerpt without summary or transcript', async () => {
        const encounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const loader = makeLoader({ patients: [PROVISIONAL], encountersNewestFirst: [encounter] });

        expect((await loader.load())?.excerpt).toBe('');
    });

    it('names the closest confirmed subject when the encounter suggests one', async () => {
        const encounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z', CONFIRMED_FIRST.uuid);
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [encounter],
        });

        const prompt = await loader.load();

        expect(prompt?.closestPatientName).toBe(patientFormatter.getDisplayName(1));
    });

    it('prefers the memorable label of the closest subject', async () => {
        const labelled = new Patient({
            uuid: 'patient-first',
            createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
            displayRank: 1,
            memorableLabel: 'The Wolf Man',
        });
        const encounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z', labelled.uuid);
        const loader = makeLoader({ patients: [labelled, PROVISIONAL], encountersNewestFirst: [encounter] });

        expect((await loader.load())?.closestPatientName).toBe('The Wolf Man');
    });

    it('ignores a suggested provisional or unknown subject', async () => {
        const encounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z', 'patient-missing');
        const loader = makeLoader({ patients: [PROVISIONAL], encountersNewestFirst: [encounter] });

        expect((await loader.load())?.closestPatientName).toBeNull();
    });

    it('skips an encounter whose patient is already confirmed', async () => {
        const confirmedEncounter = makeEncounter('enc-confirmed', CONFIRMED_FIRST.uuid, '2026-11-10T10:30:00Z');
        const provisionalEncounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [confirmedEncounter, provisionalEncounter],
        });

        expect((await loader.load())?.encounterId).toBe('enc-prov');
    });

    it('prefers the provisional prompt over the first-name prompt', async () => {
        const provisionalEncounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const firstEncounter = makeEncounter('enc-first', CONFIRMED_FIRST.uuid, '2026-11-01T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [provisionalEncounter, firstEncounter],
            encounterByPatient: [firstEncounter],
            summaries: {
                'enc-first': makeSummary('enc-first', 'First subject summary.'),
            },
        });

        expect((await loader.load())?.kind).toBe(HomeSubjectPromptKind.NewVoice);
    });

    it('offers the soft prompt on the first subject once its first summary is complete', async () => {
        const firstEncounter = makeEncounter('enc-first', CONFIRMED_FIRST.uuid, '2026-11-01T10:30:00Z');
        const newerEncounter = makeEncounter('enc-first-newer', CONFIRMED_FIRST.uuid, '2026-11-20T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST],
            encountersNewestFirst: [newerEncounter, firstEncounter],
            encounterByPatient: [newerEncounter, firstEncounter],
            summaries: { 'enc-first': makeSummary('enc-first', 'The opening line.\n\nSecond paragraph.') },
        });

        const prompt = await loader.load();

        expect(prompt?.kind).toBe(HomeSubjectPromptKind.FirstName);
        expect(prompt?.encounterId).toBe('enc-first');
        expect(prompt?.excerpt).toBe('The opening line.');
    });

    it('hides the soft prompt while the first summary is not complete', async () => {
        const firstEncounter = makeEncounter('enc-first', CONFIRMED_FIRST.uuid, '2026-11-01T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST],
            encountersNewestFirst: [firstEncounter],
            encounterByPatient: [firstEncounter],
            summaries: { 'enc-first': makeSummary('enc-first', 'Partial.', false) },
        });

        expect(await loader.load()).toBeNull();
    });

    it('hides the soft prompt once the first subject carries a memorable label', async () => {
        const labelled = new Patient({
            uuid: 'patient-first',
            createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
            displayRank: 1,
            memorableLabel: 'The Wolf Man',
        });
        const firstEncounter = makeEncounter('enc-first', labelled.uuid, '2026-11-01T10:30:00Z');
        const loader = makeLoader({
            patients: [labelled],
            encountersNewestFirst: [firstEncounter],
            encounterByPatient: [firstEncounter],
            summaries: { 'enc-first': makeSummary('enc-first', 'The opening line.') },
        });

        expect(await loader.load()).toBeNull();
    });

    it('returns no prompt without any subject', async () => {
        expect(await makeLoader().load()).toBeNull();
    });

    it('returns no prompt when a read fails', async () => {
        expect(await makeLoader({ failing: true }).load()).toBeNull();
    });
});
