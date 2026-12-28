jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, EncounterSummary, Patient, SpeechTurn, Transcription } from '@/Entity';
import { Localization } from '@/Localization';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { PatientFormatter } from '@/ViewData';
import { VoiceIdentificationLoader } from '@/State/Voice/VoiceIdentificationLoader';

dayjs.extend(utc);

const localization = new Localization();
const screenFormatter = new EncounterScreenFormatter(localization, new TurnTimingResolver());
const patientFormatter = new PatientFormatter(localization, screenFormatter);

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
    new Encounter({ therapistId: 'therapist-1',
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

const makeLoader = (options: LoaderOptions = {}): VoiceIdentificationLoader => {
    const encounter = 'encounter' in options ? options.encounter : makeEncounter();
    const patient = 'patient' in options ? options.patient : PROVISIONAL;
    const patients = options.patients ?? [PROVISIONAL, CONFIRMED];
    const summary = 'summary' in options ? options.summary : null;
    const transcription = options.transcription ?? null;

    return new VoiceIdentificationLoader(
        {
            findOne: jest.fn(async (): Promise<Encounter | null> => encounter ?? null),
            findEncounterSummary: jest.fn(async (): Promise<EncounterSummary | null> => summary ?? null),
            findTranscription: jest.fn(async (): Promise<Transcription | null> => transcription ?? null),
        } as unknown as EncounterRepository,
        {
            findOne: jest.fn(async (): Promise<Patient | null> => patient ?? null),
            findAllInCreationOrder: jest.fn(async (): Promise<readonly Patient[]> => patients),
        } as unknown as PatientRepository,
        screenFormatter,
        patientFormatter,
    );
};

const FULL_SUMMARY = new EncounterSummary({
    encounterId: 'enc-1',
    text: 'First paragraph.\n\nSecond paragraph.',
    isComplete: true,
});

describe('VoiceIdentificationLoader', () => {
    it('settles when the encounter no longer exists', async () => {
        expect((await makeLoader({ encounter: null }).load('enc-1')).isSettled).toBe(true);
    });

    it('settles when the encounter carries no subject', async () => {
        const loader = makeLoader({ encounter: makeEncounter({ patientId: null }) });

        expect((await loader.load('enc-1')).isSettled).toBe(true);
    });

    it('settles when the attached subject is unknown', async () => {
        expect((await makeLoader({ patient: null }).load('enc-1')).isSettled).toBe(true);
    });

    it('settles when the subject is already confirmed and named', async () => {
        const loader = makeLoader({
            encounter: makeEncounter({ patientId: CONFIRMED.uuid }),
            patient: CONFIRMED,
        });

        expect((await loader.load('enc-1')).isSettled).toBe(true);
    });

    it('exposes the recap, the subject uuid, the pseudonym and the closest named subject', async () => {
        const encounter = makeEncounter();
        const snapshot = await makeLoader({ encounter, summary: FULL_SUMMARY }).load('enc-1');

        expect(snapshot.encounterTitle).toBe(screenFormatter.getTitleOf(encounter.getCreatedAt()));
        expect(snapshot.durationLabel).toBe(screenFormatter.getDurationOf(1_800_000));
        expect(snapshot.summaryParagraphs).toEqual(['First paragraph.', 'Second paragraph.']);
        expect(snapshot.patientUuid).toBe(PROVISIONAL.uuid);
        expect(snapshot.pseudonym).toBe(patientFormatter.getPseudonymOf(2));
        expect(snapshot.closestPatientId).toBe(CONFIRMED.uuid);
        expect(snapshot.closestPatientName).toBe('The wolf man');
        expect(snapshot.isProvisional).toBe(true);
    });

    it('names the closest confirmed subject by its pseudonym when it has no label', async () => {
        const loader = makeLoader({
            encounter: makeEncounter({ suggestedPatientId: UNNAMED_CONFIRMED.uuid }),
            patients: [PROVISIONAL, UNNAMED_CONFIRMED],
        });

        const snapshot = await loader.load('enc-1');

        expect(snapshot.closestPatientName).toBe(patientFormatter.getPseudonymOf(1));
    });

    it('falls back to the transcript opening words without a complete summary', async () => {
        const loader = makeLoader({
            summary: new EncounterSummary({ encounterId: 'enc-1', text: 'Partial.', isComplete: false }),
            transcription: new Transcription({
                encounterId: 'enc-1',
                speechTurns: [new SpeechTurn('turn-0', 0, 1_200, 'Opening words.', 'patient', 0.9)],
            }),
        });

        expect((await loader.load('enc-1')).summaryParagraphs).toEqual(['Opening words.']);
    });

    it('exposes no paragraph without summary or transcript', async () => {
        expect((await makeLoader().load('enc-1')).summaryParagraphs).toEqual([]);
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

        const snapshot = await loader.load('enc-1');

        expect(snapshot.closestPatientId).toBeNull();
        expect(snapshot.closestPatientName).toBeNull();
    });

    it('ignores a suggested subject that is unknown', async () => {
        const loader = makeLoader({ encounter: makeEncounter({ suggestedPatientId: 'patient-missing' }) });

        expect((await loader.load('enc-1')).closestPatientId).toBeNull();
    });

    it('exposes a confirmed but unnamed first subject as not provisional', async () => {
        const loader = makeLoader({
            encounter: makeEncounter({ patientId: UNNAMED_CONFIRMED.uuid, suggestedPatientId: null }),
            patient: UNNAMED_CONFIRMED,
            patients: [UNNAMED_CONFIRMED],
        });

        const snapshot = await loader.load('enc-1');

        expect(snapshot.isProvisional).toBe(false);
        expect(snapshot.patientUuid).toBe(UNNAMED_CONFIRMED.uuid);
        expect(snapshot.pseudonym).toBe(patientFormatter.getPseudonymOf(1));
    });
});
