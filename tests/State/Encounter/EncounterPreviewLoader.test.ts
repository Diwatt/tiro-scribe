jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, Patient, SpeechTurn, Transcription } from '@/Entity';
import { Localization } from '@/Localization';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterPreviewFormatter } from '@/ViewData/Encounter/EncounterPreviewFormatter';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { PatientFormatter } from '@/ViewData/Patient/PatientFormatter';
import { EncounterPreviewLoader } from '@/State/Encounter/EncounterPreviewLoader';

dayjs.extend(utc);

const localization = new Localization();
const patientFormatter = new PatientFormatter(
    localization,
    new EncounterScreenFormatter(localization, new TurnTimingResolver()),
);
const display = new EncounterPreviewFormatter(localization, patientFormatter);

const PATIENT_OLD = new Patient({ uuid: 'patient-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z') });
const PATIENT_NEW = new Patient({ uuid: 'patient-new', createdAt: dayjs.utc('2026-02-01T10:00:00Z') });

const ENCOUNTER_ASSIGNED = new Encounter({ therapistId: 'therapist-1',
    uuid: 'enc-assigned',
    patientId: 'patient-new',
    createdAt: dayjs.utc('2026-03-02T10:00:00Z'),
});
const ENCOUNTER_WITHOUT_PATIENT = new Encounter({ therapistId: 'therapist-1',
    uuid: 'enc-none',
    createdAt: dayjs.utc('2026-03-01T10:00:00Z'),
});
const ENCOUNTER_UNKNOWN_PATIENT = new Encounter({ therapistId: 'therapist-1',
    uuid: 'enc-unknown',
    patientId: 'patient-missing',
    createdAt: dayjs.utc('2026-02-15T10:00:00Z'),
});

const TRANSCRIPTION = new Transcription({
    encounterId: 'enc-assigned',
    speechTurns: [new SpeechTurn('turn-0', 0, 1_200, 'Opening words.', 'patient', 0.9)],
});

const makeLoader = (
    encounters: Encounter[] = [ENCOUNTER_ASSIGNED, ENCOUNTER_WITHOUT_PATIENT, ENCOUNTER_UNKNOWN_PATIENT],
) => {
    const findRecent = jest.fn().mockResolvedValue(encounters);
    const findAllNewestFirst = jest.fn().mockResolvedValue(encounters);
    const findTranscription = jest.fn(async (encounter: Encounter) =>
        encounter.getUuid() === 'enc-assigned' ? TRANSCRIPTION : null,
    );
    const loader = new EncounterPreviewLoader(
        { findRecent, findAllNewestFirst, findTranscription } as unknown as EncounterRepository,
        { findAllInCreationOrder: jest.fn().mockResolvedValue([PATIENT_OLD, PATIENT_NEW]) } as unknown as PatientRepository,
        display,
    );

    return { loader, findRecent, findAllNewestFirst };
};

describe('EncounterPreviewLoader.loadRecent', () => {
    it('asks for the requested limit and names each subject by its creation rank', async () => {
        const { loader, findRecent } = makeLoader();

        const previews = await loader.loadRecent(5);

        expect(findRecent).toHaveBeenCalledWith(5);
        expect(previews.map((preview) => preview.id)).toEqual(['enc-assigned', 'enc-none', 'enc-unknown']);
        expect(previews[0].patientName).toBe(patientFormatter.getDisplayName(2));
        expect(previews[0].excerpt).toBe('Opening words.');
    });

    it('keeps the generic subject label when no patient is attached', async () => {
        const { loader } = makeLoader();

        const previews = await loader.loadRecent(5);

        expect(previews[1].patientName).toBe(patientFormatter.getDisplayName(null));
        expect(previews[1].excerpt).toBe('');
    });

    it('keeps the generic subject label when the attached patient is unknown', async () => {
        const { loader } = makeLoader();

        const previews = await loader.loadRecent(5);

        expect(previews[2].patientName).toBe(patientFormatter.getDisplayName(null));
    });
});

describe('EncounterPreviewLoader display ranks', () => {
    it('names a patient by its persisted display rank rather than its creation order', async () => {
        const ranked = [
            new Patient({ uuid: 'patient-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z'), displayRank: 3 }),
            new Patient({ uuid: 'patient-new', createdAt: dayjs.utc('2026-02-01T10:00:00Z'), displayRank: 1 }),
        ];
        const encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-ranked', patientId: 'patient-old' });
        const loader = new EncounterPreviewLoader(
            {
                findRecent: jest.fn().mockResolvedValue([encounter]),
                findAllNewestFirst: jest.fn().mockResolvedValue([encounter]),
                findTranscription: jest.fn().mockResolvedValue(null),
            } as unknown as EncounterRepository,
            { findAllInCreationOrder: jest.fn().mockResolvedValue(ranked) } as unknown as PatientRepository,
            display,
        );

        const previews = await loader.loadRecent(1);

        expect(previews[0].patientName).toBe(patientFormatter.getDisplayName(3));
    });
});

describe('EncounterPreviewLoader memorable labels', () => {
    it('names a labelled patient by its memorable label and keys its colour by patient uuid', async () => {
        const labelled = new Patient({
            uuid: 'patient-new',
            createdAt: dayjs.utc('2026-02-01T10:00:00Z'),
            memorableLabel: 'The Wolf Man',
        });
        const loader = new EncounterPreviewLoader(
            {
                findRecent: jest.fn().mockResolvedValue([ENCOUNTER_ASSIGNED]),
                findAllNewestFirst: jest.fn().mockResolvedValue([ENCOUNTER_ASSIGNED]),
                findTranscription: jest.fn().mockResolvedValue(null),
            } as unknown as EncounterRepository,
            {
                findAllInCreationOrder: jest.fn().mockResolvedValue([PATIENT_OLD, labelled]),
            } as unknown as PatientRepository,
            display,
        );

        const previews = await loader.loadRecent(1);

        expect(previews[0].patientName).toBe('The Wolf Man');
        expect(previews[0].patientKey).toBe('patient-new');
    });
});

describe('EncounterPreviewLoader.loadAll', () => {
    it('reads every encounter without a limit', async () => {
        const { loader, findAllNewestFirst, findRecent } = makeLoader();

        const previews = await loader.loadAll();

        expect(findAllNewestFirst).toHaveBeenCalled();
        expect(findRecent).not.toHaveBeenCalled();
        expect(previews).toHaveLength(3);
    });
});
