jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import { Encounter, EncounterSummary, NamedPatient, NumberedPatient, Patient, SpeakerAttribution, SpeechTurn, Transcription } from '@/Entity';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientRepository as PatientRepositoryClass } from '@/Repository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { HomePatientCardKind } from '@/ViewModel/Home/Value/HomePatientCardKind';
import { HomePatientCardLoader } from '@/ViewModel/Home/HomePatientCardLoader';

dayjs.extend(utc);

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

const makeLoader = (options: LoaderOptions = {}): HomePatientCardLoader => {
    const patients = options.patients ?? [];
    const encountersNewestFirst = options.encountersNewestFirst ?? [];
    const encounterByPatient = options.encounterByPatient;
    const summaries = options.summaries ?? {};
    const transcriptions = options.transcriptions ?? {};
    const fail = async (): Promise<never> => {
        throw new Error('read failed');
    };
    const repository = {
        findAllNewestFirst: options.failing === true ? jest.fn(fail) : jest.fn(async () => [...encountersNewestFirst]),
        findByPatient:
            options.failing === true
                ? jest.fn(fail)
                : jest.fn(async (patientUuid: string) =>
                      (encounterByPatient ?? encountersNewestFirst).filter(
                          (candidate) => candidate.getPatientId() === patientUuid,
                      ),
                  ),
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
        findOne:
            options.failing === true
                ? jest.fn(fail)
                : jest.fn(async (where: { uuid: string }) =>
                      patients.find((patient) => patient.getUuid() === where.uuid) ?? null,
                  ),
        getCreationRank:
            options.failing === true
                ? jest.fn(fail)
                : jest.fn(async (patientUuid: string) =>
                      PatientRepositoryClass.getCreationRanks(patients).get(patientUuid) ?? null,
                  ),
    } as unknown as PatientRepository;
    const identityReader = new PatientIdentityReader(patientRepository);
    const confirmationReader = new PatientConfirmationReader(repository, patientRepository, identityReader);

    return new HomePatientCardLoader(repository, patientRepository, confirmationReader, logger);
};

const makeEncounter = (uuid: string, patientId: string | null, createdAt: string, suggestedPatientId: string | null = null) =>
    new Encounter({ therapistId: 'therapist-1',
        uuid,
        patientId,
        createdAt: dayjs.utc(createdAt),
        suggestedPatientId,
    });

describe('HomePatientCardLoader', () => {
    it('shows the newest provisional voice with its summary opening line and date', async () => {
        const encounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [encounter],
            summaries: { 'enc-prov': makeSummary('enc-prov', 'The first line.\nMore detail.\n\nSecond paragraph.') },
        });

        const card = await loader.load();

        expect(card?.kind).toBe(HomePatientCardKind.NewVoice);
        expect(card?.encounter).toBe(encounter);
        expect(card?.excerpt).toBe('The first line.');
        expect(card?.closest).toBeNull();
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
                    speechTurns: [new SpeechTurn('turn-0', 0, 1_200, 'Opening words.', 0.9, new SpeakerAttribution('patient'))],
                }),
            },
        });

        const card = await loader.load();

        expect(card?.excerpt).toBe('Opening words.');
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

        const card = await loader.load();

        expect(card?.closest).toEqual(new NumberedPatient(CONFIRMED_FIRST.uuid, 1));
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

        expect((await loader.load())?.closest).toEqual(new NamedPatient(labelled.uuid, 'The Wolf Man'));
    });

    it('ignores a suggested provisional or unknown subject', async () => {
        const encounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z', 'patient-missing');
        const loader = makeLoader({ patients: [PROVISIONAL], encountersNewestFirst: [encounter] });

        expect((await loader.load())?.closest).toBeNull();
    });

    it('skips an encounter whose patient is already confirmed', async () => {
        const confirmedEncounter = makeEncounter('enc-confirmed', CONFIRMED_FIRST.uuid, '2026-11-10T10:30:00Z');
        const provisionalEncounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [confirmedEncounter, provisionalEncounter],
        });

        expect((await loader.load())?.encounter.getUuid()).toBe('enc-prov');
    });

    it('shows the newest encounter of a provisional patient that carries several encounters', async () => {
        const newerEncounter = makeEncounter('enc-prov-newer', PROVISIONAL.uuid, '2026-11-10T10:30:00Z');
        const olderEncounter = makeEncounter('enc-prov-older', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [newerEncounter, olderEncounter],
        });

        const card = await loader.load();

        expect(card?.kind).toBe(HomePatientCardKind.NewVoice);
        expect(card?.encounter).toBe(newerEncounter);
    });

    it('reads the suggestion carried by an older encounter of the same provisional', async () => {
        const newerEncounter = makeEncounter('enc-prov-newer', PROVISIONAL.uuid, '2026-11-10T10:30:00Z');
        const olderEncounter = makeEncounter(
            'enc-prov-older',
            PROVISIONAL.uuid,
            '2026-11-04T10:30:00Z',
            CONFIRMED_FIRST.uuid,
        );
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [newerEncounter, olderEncounter],
        });

        const card = await loader.load();

        expect(card?.closest).toEqual(new NumberedPatient(CONFIRMED_FIRST.uuid, 1));
    });

    it('prefers the provisional card over the first-name card', async () => {
        const provisionalEncounter = makeEncounter('enc-prov', PROVISIONAL.uuid, '2026-11-04T10:30:00Z');
        const firstEncounter = makeEncounter('enc-first', CONFIRMED_FIRST.uuid, '2026-11-01T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, PROVISIONAL],
            encountersNewestFirst: [provisionalEncounter, firstEncounter],
            encounterByPatient: [provisionalEncounter, firstEncounter],
            summaries: {
                'enc-first': makeSummary('enc-first', 'First subject summary.'),
            },
        });

        expect((await loader.load())?.kind).toBe(HomePatientCardKind.NewVoice);
    });

    it('offers the soft card on the first subject with its newest encounter and summary line', async () => {
        const firstEncounter = makeEncounter('enc-first', CONFIRMED_FIRST.uuid, '2026-11-01T10:30:00Z');
        const newerEncounter = makeEncounter('enc-first-newer', CONFIRMED_FIRST.uuid, '2026-11-20T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST],
            encountersNewestFirst: [newerEncounter, firstEncounter],
            encounterByPatient: [newerEncounter, firstEncounter],
            summaries: { 'enc-first-newer': makeSummary('enc-first-newer', 'The opening line.\n\nSecond paragraph.') },
        });

        const card = await loader.load();

        expect(card?.kind).toBe(HomePatientCardKind.FirstName);
        expect(card?.encounter.getUuid()).toBe('enc-first-newer');
        expect(card?.excerpt).toBe('The opening line.');
    });

    it('keeps the soft card while the summary is missing, on the transcript excerpt', async () => {
        const firstEncounter = makeEncounter('enc-first', CONFIRMED_FIRST.uuid, '2026-11-01T10:30:00Z');
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST],
            encountersNewestFirst: [firstEncounter],
            encounterByPatient: [firstEncounter],
            summaries: { 'enc-first': makeSummary('enc-first', 'Partial.', false) },
            transcriptions: {
                'enc-first': new Transcription({
                    encounterId: 'enc-first',
                    speechTurns: [new SpeechTurn('turn-0', 0, 1_200, 'Opening words.', 0.9, new SpeakerAttribution('patient'))],
                }),
            },
        });

        const card = await loader.load();

        expect(card?.kind).toBe(HomePatientCardKind.FirstName);
        expect(card?.excerpt).toBe('Opening words.');
    });

    it('prefers the confirmed subject without a label seen most recently', async () => {
        const older = makeEncounter('enc-older', CONFIRMED_FIRST.uuid, '2026-11-01T10:30:00Z');
        const newer = makeEncounter('enc-newer', PROVISIONAL.uuid, '2026-11-20T10:30:00Z');
        const justConfirmed = new Patient({
            uuid: PROVISIONAL.uuid,
            createdAt: dayjs.utc('2026-02-01T10:00:00Z'),
            displayRank: 2,
            isConfirmed: true,
        });
        const loader = makeLoader({
            patients: [CONFIRMED_FIRST, justConfirmed],
            encountersNewestFirst: [newer, older],
            encounterByPatient: [newer, older],
        });

        const card = await loader.load();

        expect(card?.kind).toBe(HomePatientCardKind.FirstName);
        expect(card?.encounter.getUuid()).toBe('enc-newer');
    });

    it('hides the soft card once the first subject carries a memorable label', async () => {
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

    it('returns no card without any subject', async () => {
        expect(await makeLoader().load()).toBeNull();
    });

    it('returns no card when a read fails', async () => {
        expect(await makeLoader({ failing: true }).load()).toBeNull();
    });
});
