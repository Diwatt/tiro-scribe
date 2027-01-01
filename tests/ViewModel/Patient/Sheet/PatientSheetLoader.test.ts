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
    NumberedPatient,
    Patient,
    QueueItem,
    QueueItemStatus,
    SpeakerAttribution,
    SpeechTurn,
    StepKey,
    Transcription,
} from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import type { QueueItemRepository } from '@/Repository';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterReadinessReader } from '@/Pipeline';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { PatientSheetLoader } from '@/ViewModel/Patient/Sheet/PatientSheetLoader';

dayjs.extend(utc);

const NEWEST = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-new',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-03-01T10:00:00Z'),
});
const OLDEST = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-old',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
});

const makeLoader = (options: {
    patients?: readonly Patient[];
    encounters?: readonly Encounter[];
    queueItems?: (encounterId: string) => QueueItem[];
    summary?: EncounterSummary | null;
} = {}) => {
    const transcription = new Transcription({
        encounterId: 'enc-old',
        speechTurns: [new SpeechTurn('turn-1', 0, 1_000, 'Opening words', 1, new SpeakerAttribution('patient'))],
    });
    const patientRepository = {
        findAllInCreationOrder: jest
            .fn()
            .mockResolvedValue(options.patients ?? [new Patient({ uuid: 'patient-a' }), new Patient({ uuid: 'patient-b' })]),
    };
    const encounterRepository = {
        findByPatient: jest.fn().mockResolvedValue(options.encounters ?? [NEWEST, OLDEST]),
        findTranscription: jest.fn(async (encounter: Encounter) =>
            encounter.getUuid() === 'enc-old' ? transcription : null,
        ),
        findEncounterSummary: jest.fn().mockResolvedValue(options.summary ?? null),
    };
    const queueItemRepository = {
        findByEncounter: jest.fn(async (encounterId: string) => options.queueItems?.(encounterId) ?? []),
        findByEncounters: jest.fn(async (encounterIds: readonly string[]) =>
            encounterIds.flatMap((encounterId) => options.queueItems?.(encounterId) ?? []),
        ),
    };
    const loader = new PatientSheetLoader(
        patientRepository as unknown as PatientRepository,
        encounterRepository as unknown as EncounterRepository,
        new EncounterReadinessReader(queueItemRepository as unknown as QueueItemRepository),
        new PatientIdentityReader(patientRepository as unknown as PatientRepository),
    );

    return { loader, encounterRepository };
};

describe('PatientSheetLoader', () => {
    it('reads the patient facts, its encounters newest first and their excerpts', async () => {
        const { loader } = makeLoader();

        const loaded = await loader.load('patient-b');

        expect(loaded.patientUuid).toBe('patient-b');
        expect(loaded.subject).toEqual(new NumberedPatient('patient-b', 2));
        expect(loaded.isConfirmed).toBe(true);
        expect(loaded.memorableLabel).toBeNull();
        expect(loaded.encounters.map((candidate) => candidate.encounter.getUuid())).toEqual(['enc-new', 'enc-old']);
        expect(loaded.encounters[0].openingWords).toBe('');
        expect(loaded.encounters[1].openingWords).toBe('Opening words');
    });

    it('throws when the patient no longer exists', async () => {
        await expect(makeLoader().loader.load('patient-unknown')).rejects.toBeInstanceOf(PatientNotFoundException);
    });

    it('exposes the provisional patient as not confirmed', async () => {
        const { loader } = makeLoader({
            patients: [new Patient({ uuid: 'patient-a' }), new Patient({ uuid: 'patient-b', isConfirmed: false })],
        });

        const loaded = await loader.load('patient-b');

        expect(loaded.isConfirmed).toBe(false);
    });

    it('keeps the persisted display rank of the patient', async () => {
        const { loader } = makeLoader({
            patients: [
                new Patient({ uuid: 'patient-b', displayRank: 4 }),
                new Patient({ uuid: 'patient-a', displayRank: 1 }),
            ],
        });

        const loaded = await loader.load('patient-b');

        expect(loaded.subject).toEqual(new NumberedPatient('patient-b', 4));
    });

    it('reads the memorable label the therapist gave the patient', async () => {
        const { loader } = makeLoader({
            patients: [new Patient({ uuid: 'patient-a' }), new Patient({ uuid: 'patient-b', memorableLabel: 'Marc' })],
        });

        const loaded = await loader.load('patient-b');

        expect(loaded.memorableLabel).toBe('Marc');
        expect(loaded.canName()).toBe(false);
    });

    it('reads the summary of the last encounter', async () => {
        const summary = new EncounterSummary({ encounterId: 'enc-new', text: 'Le patient dort mieux.', isComplete: true });
        const { loader, encounterRepository } = makeLoader({ summary });

        const loaded = await loader.load('patient-b');

        expect(encounterRepository.findEncounterSummary).toHaveBeenCalledWith('enc-new');
        expect(loaded.lastSummary).toBe(summary);
    });

    it('leaves the last summary empty for a patient without encounters', async () => {
        const { loader, encounterRepository } = makeLoader({ encounters: [] });

        const loaded = await loader.load('patient-b');

        expect(loaded.lastSummary).toBeNull();
        expect(loaded.encounters).toEqual([]);
        expect(encounterRepository.findEncounterSummary).not.toHaveBeenCalled();
    });

    it('marks an encounter readable once its transcript and speakers are whole', async () => {
        const readable = (encounterId: string): QueueItem[] => [
            new QueueItem({ encounterId, step: StepKey.Asr, status: QueueItemStatus.Completed }),
            new QueueItem({ encounterId, step: StepKey.SpeakerAttribution, status: QueueItemStatus.Completed }),
        ];
        const { loader } = makeLoader({ queueItems: readable });

        const loaded = await loader.load('patient-b');

        expect(loaded.encounters.every((candidate) => candidate.isReadable)).toBe(true);
    });

    it('leaves an encounter unreadable while its passes are pending', async () => {
        const { loader } = makeLoader();

        const loaded = await loader.load('patient-b');

        expect(loaded.encounters.every((candidate) => !candidate.isReadable)).toBe(true);
    });
});
