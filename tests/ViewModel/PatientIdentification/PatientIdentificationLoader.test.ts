jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
    Encounter,
    EncounterSummary,
    NamedPatient,
    NumberedPatient,
    Patient,
    SpeakerAttribution,
    SpeechTurn,
    Transcription,
} from '@/Entity';
import { type EncounterRepository, PatientRepository } from '@/Repository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { PatientIdentificationLoader } from '@/ViewModel/PatientIdentification/PatientIdentificationLoader';

dayjs.extend(utc);

const CONFIRMED = new Patient({
    uuid: 'patient-confirmed',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
    displayRank: 1,
    isConfirmed: true,
    memorableLabel: 'The wolf man',
});
const UNNAMED_CONFIRMED = new Patient({
    uuid: 'patient-unnamed',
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

const makeEncounter = (overrides: Partial<Encounter> = {}): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid: 'enc-1',
        patientId: PROVISIONAL.uuid,
        createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
        totalDuration: 1_800_000,
        suggestedPatientId: CONFIRMED.uuid,
        ...overrides,
    });

interface LoaderOptions {
    encounter?: Encounter | null;
    patient?: Patient | null;
    patients?: readonly Patient[];
    summary?: EncounterSummary | null;
    transcription?: Transcription | null;
}

const makeLoader = (options: LoaderOptions = {}): PatientIdentificationLoader => {
    const encounter = 'encounter' in options ? options.encounter : makeEncounter();
    const patient = 'patient' in options ? options.patient : PROVISIONAL;
    const patients = options.patients ?? [PROVISIONAL, CONFIRMED];
    const summary = 'summary' in options ? options.summary : null;
    const transcription = options.transcription ?? null;
    const patientsById = new Map(patients.map((candidate) => [candidate.getUuid(), candidate]));
    if (patient === null || patient === undefined) {
        patientsById.delete(encounter?.getPatientId() ?? '');
    } else {
        patientsById.set(patient.getUuid(), patient);
    }

    const encounterRepository = {
        findOne: jest.fn(async (): Promise<Encounter | null> => encounter ?? null),
        findEncounterSummary: jest.fn(async (): Promise<EncounterSummary | null> => summary ?? null),
        findTranscription: jest.fn(async (): Promise<Transcription | null> => transcription ?? null),
    } as unknown as EncounterRepository;
    const patientRepository = {
        findOne: jest.fn(async (where: { uuid: string }): Promise<Patient | null> => patientsById.get(where.uuid) ?? null),
        findAllInCreationOrder: jest.fn(async (): Promise<readonly Patient[]> => patients),
        getCreationRank: jest.fn(async (patientUuid: string): Promise<number | null> =>
            PatientRepository.getCreationRanks(patients).get(patientUuid) ?? null,
        ),
    } as unknown as PatientRepository;
    const identityReader = new PatientIdentityReader(patientRepository);
    const confirmationReader = new PatientConfirmationReader(encounterRepository, patientRepository, identityReader);

    return new PatientIdentificationLoader(encounterRepository, patientRepository, identityReader, confirmationReader);
};

const FULL_SUMMARY = new EncounterSummary({
    encounterId: 'enc-1',
    text: 'First paragraph.\n\nSecond paragraph.',
    isComplete: true,
    pseudonymProposals: ['The open door', 'The long winter', 'The quiet shore'],
});

describe('PatientIdentificationLoader', () => {
    it('settles when the encounter no longer exists', async () => {
        expect(await makeLoader({ encounter: null }).load('enc-1')).toBeNull();
    });

    it('settles when the encounter carries no subject', async () => {
        const loader = makeLoader({ encounter: makeEncounter({ patientId: null }) });

        expect(await loader.load('enc-1')).toBeNull();
    });

    it('settles when the attached subject is unknown', async () => {
        expect(await makeLoader({ patient: null }).load('enc-1')).toBeNull();
    });

    it('settles when the subject is already confirmed and named', async () => {
        const loader = makeLoader({
            encounter: makeEncounter({ patientId: CONFIRMED.uuid }),
            patient: CONFIRMED,
        });

        expect(await loader.load('enc-1')).toBeNull();
    });

    it('exposes the encounter, the subject facts, the paragraphs and the closest subject', async () => {
        const encounter = makeEncounter();
        const loaded = await makeLoader({ encounter, summary: FULL_SUMMARY }).load('enc-1');

        expect(loaded?.encounter).toBe(encounter);
        expect(loaded?.patientUuid).toBe(PROVISIONAL.uuid);
        expect(loaded?.patient).toEqual(new NumberedPatient(PROVISIONAL.uuid, 2));
        expect(loaded?.isProvisional).toBe(true);
        expect(loaded?.summaryParagraphs).toEqual(['First paragraph.', 'Second paragraph.']);
        expect(loaded?.pseudonymProposals).toEqual(['The open door', 'The long winter', 'The quiet shore']);
        expect(loaded?.closest).toEqual(new NamedPatient(CONFIRMED.uuid, 'The wolf man'));
    });

    it('reads the closest confirmed subject by its pseudonym when it has no label', async () => {
        const loader = makeLoader({
            encounter: makeEncounter({ suggestedPatientId: UNNAMED_CONFIRMED.uuid }),
            patients: [PROVISIONAL, UNNAMED_CONFIRMED],
        });

        const loaded = await loader.load('enc-1');

        expect(loaded?.closest).toEqual(new NumberedPatient(UNNAMED_CONFIRMED.uuid, 1));
    });

    it('leaves the subject null without a creation rank', async () => {
        const loader = makeLoader({ patients: [CONFIRMED] });

        const loaded = await loader.load('enc-1');

        expect(loaded?.patient).toBeNull();
    });

    it('falls back to the transcript opening words without a complete summary', async () => {
        const loader = makeLoader({
            summary: new EncounterSummary({ encounterId: 'enc-1', text: 'Partial.', isComplete: false }),
            transcription: new Transcription({
                encounterId: 'enc-1',
                speechTurns: [new SpeechTurn('turn-0', 0, 1_200, 'Opening words.', 0.9, new SpeakerAttribution('patient'))],
            }),
        });

        expect(await loader.load('enc-1')).toEqual(
            expect.objectContaining({ summaryParagraphs: ['Opening words.'], pseudonymProposals: [] }),
        );
    });

    it('builds the fallback opening from the first turns', async () => {
        const loader = makeLoader({
            transcription: new Transcription({
                encounterId: 'enc-1',
                speechTurns: [
                    new SpeechTurn('turn-0', 0, 1_200, 'First turn.', 0.9, new SpeakerAttribution('patient')),
                    new SpeechTurn('turn-1', 1_200, 2_400, '   ', 0.9, new SpeakerAttribution('therapist')),
                    new SpeechTurn('turn-2', 2_400, 3_600, 'Second turn.', 0.9, new SpeakerAttribution('therapist')),
                ],
            }),
        });

        expect((await loader.load('enc-1'))?.summaryParagraphs).toEqual(['First turn. Second turn.']);
    });

    it('bounds the fallback opening to the turn budget', async () => {
        const turns = Array.from(
            { length: PatientIdentificationLoader.TRANSCRIPT_OPENING_MAX_TURNS + 2 },
            (_unused, index) => new SpeechTurn(`turn-${index}`, index * 100, index * 100 + 50, `Turn ${index}.`, 0.9, new SpeakerAttribution('patient')),
        );
        const loader = makeLoader({
            transcription: new Transcription({ encounterId: 'enc-1', speechTurns: turns }),
        });

        const opening = (await loader.load('enc-1'))?.summaryParagraphs[0] ?? '';

        expect(opening).toContain(`Turn ${PatientIdentificationLoader.TRANSCRIPT_OPENING_MAX_TURNS - 1}.`);
        expect(opening).not.toContain(`Turn ${PatientIdentificationLoader.TRANSCRIPT_OPENING_MAX_TURNS}.`);
    });

    it('exposes no paragraph without summary or transcript', async () => {
        expect((await makeLoader().load('enc-1'))?.summaryParagraphs).toEqual([]);
    });

    it('ignores a suggested subject that is not confirmed', async () => {
        const other = new Patient({
            uuid: 'patient-unconfirmed',
            createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
            displayRank: 1,
            isConfirmed: false,
        });
        const loader = makeLoader({
            encounter: makeEncounter({ suggestedPatientId: other.uuid }),
            patients: [PROVISIONAL, other],
        });

        const loaded = await loader.load('enc-1');

        expect(loaded?.closest).toBeNull();
    });

    it('ignores a suggested subject that is unknown', async () => {
        const loader = makeLoader({ encounter: makeEncounter({ suggestedPatientId: 'patient-missing' }) });

        expect((await loader.load('enc-1'))?.closest).toBeNull();
    });

    it('exposes a confirmed but unnamed first subject as not provisional', async () => {
        const loader = makeLoader({
            encounter: makeEncounter({ patientId: UNNAMED_CONFIRMED.uuid, suggestedPatientId: null }),
            patient: UNNAMED_CONFIRMED,
            patients: [UNNAMED_CONFIRMED],
        });

        const loaded = await loader.load('enc-1');

        expect(loaded?.isProvisional).toBe(false);
        expect(loaded?.patientUuid).toBe(UNNAMED_CONFIRMED.uuid);
        expect(loaded?.patient).toEqual(new NumberedPatient(UNNAMED_CONFIRMED.uuid, 1));
    });
});
