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
    NamedPatient,
    NumberedPatient,
    Patient,
    QueueItem,
    QueueItemStatus,
    SpeakerAttribution,
    SpeechTurn,
    StepKey,
    Transcription,
} from '@/Entity';
import type { EncounterRepository, PatientRepository, QueueItemRepository } from '@/Repository';
import { EncounterReadinessReader } from '@/Pipeline';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { EncounterPreviewLoader } from '@/ViewModel/Encounter/List/EncounterPreviewLoader';

dayjs.extend(utc);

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
    speechTurns: [new SpeechTurn('turn-0', 0, 1_200, 'Opening words.', 0.9, new SpeakerAttribution('patient'))],
});

const makeDiarisedQueueItems = (
    readableIds: readonly string[] = ['enc-assigned', 'enc-none', 'enc-unknown'],
    analyzedIds: readonly string[] = ['enc-assigned', 'enc-none', 'enc-unknown'],
) => {
    const itemsOf = (encounterId: string) => {
        const isReadable = readableIds.includes(encounterId);
        const isAnalyzed = analyzedIds.includes(encounterId);
        const items = [
            new QueueItem({
                encounterId,
                step: StepKey.Asr,
                status: isReadable ? QueueItemStatus.Completed : QueueItemStatus.Pending,
            }),
            new QueueItem({
                encounterId,
                step: StepKey.SpeakerAttribution,
                status: isReadable ? QueueItemStatus.Completed : QueueItemStatus.Pending,
            }),
        ];
        if (isAnalyzed) {
            items.push(
                new QueueItem({ encounterId, step: StepKey.Prosody, status: QueueItemStatus.Completed }),
            );
        }

        return items;
    };

    return {
        findByEncounter: jest.fn(async (encounterId: string) => itemsOf(encounterId)),
        findByEncounters: jest.fn(async (encounterIds: readonly string[]) =>
            encounterIds.flatMap((encounterId) => itemsOf(encounterId)),
        ),
    };
};

const buildLoader = (
    encounterRepository: EncounterRepository,
    patientRepository: PatientRepository,
    queueItemRepository: QueueItemRepository,
): EncounterPreviewLoader =>
    new EncounterPreviewLoader(
        encounterRepository,
        patientRepository,
        new EncounterReadinessReader(queueItemRepository),
        new PatientIdentityReader(patientRepository),
    );

const makeLoader = (
    encounters: Encounter[] = [ENCOUNTER_ASSIGNED, ENCOUNTER_WITHOUT_PATIENT, ENCOUNTER_UNKNOWN_PATIENT],
    readableIds: readonly string[] = ['enc-assigned', 'enc-none', 'enc-unknown'],
    analyzedIds: readonly string[] = ['enc-assigned', 'enc-none', 'enc-unknown'],
) => {
    const findAllNewestFirst = jest.fn().mockResolvedValue(encounters);
    const findTranscription = jest.fn(async (encounter: Encounter) =>
        encounter.getUuid() === 'enc-assigned' ? TRANSCRIPTION : null,
    );
    const queueItemRepository = makeDiarisedQueueItems(readableIds, analyzedIds);
    const patientRepository = {
        findAllInCreationOrder: jest.fn().mockResolvedValue([PATIENT_OLD, PATIENT_NEW]),
    } as unknown as PatientRepository;
    const loader = buildLoader(
        { findAllNewestFirst, findTranscription } as unknown as EncounterRepository,
        patientRepository,
        queueItemRepository as unknown as QueueItemRepository,
    );

    return { loader, findAllNewestFirst, queueItemRepository };
};

describe('EncounterPreviewLoader.loadRecent', () => {
    it('takes the newest diarised encounters and names each subject by its creation rank', async () => {
        const { loader, queueItemRepository } = makeLoader();

        const previews = await loader.loadRecent(5);

        expect(queueItemRepository.findByEncounters).toHaveBeenCalledWith([
            'enc-assigned',
            'enc-none',
            'enc-unknown',
        ]);
        expect(previews.every((preview) => !preview.isAnalysisInProgress)).toBe(true);
        expect(previews.map((preview) => preview.uuid)).toEqual(['enc-assigned', 'enc-none', 'enc-unknown']);
        expect(previews[0].subject).toEqual(new NumberedPatient('patient-new', 2));
        expect(previews[0].excerpt).toBe('Opening words.');
    });

    it('lists only the encounters whose transcript and speakers are whole', async () => {
        const { loader } = makeLoader(undefined, ['enc-assigned']);

        const previews = await loader.loadRecent(5);

        expect(previews.map((preview) => preview.uuid)).toEqual(['enc-assigned']);
    });

    it('reads the queue items of the batch in one query', async () => {
        const { loader, queueItemRepository } = makeLoader([ENCOUNTER_ASSIGNED], ['enc-assigned']);

        await loader.loadRecent(5);

        expect(queueItemRepository.findByEncounters).toHaveBeenCalledWith(['enc-assigned']);
        expect(queueItemRepository.findByEncounter).not.toHaveBeenCalled();
    });

    it('marks a readable encounter whose voice is not measured yet as analysis in progress', async () => {
        const { loader } = makeLoader(undefined, ['enc-assigned', 'enc-none', 'enc-unknown'], ['enc-assigned']);

        const previews = await loader.loadRecent(5);

        expect(previews.find((preview) => preview.uuid === 'enc-assigned')?.isAnalysisInProgress).toBe(false);
        expect(previews.find((preview) => preview.uuid === 'enc-none')?.isAnalysisInProgress).toBe(true);
    });

    it('applies the limit after the diarisation filter', async () => {
        const { loader } = makeLoader(
            [ENCOUNTER_ASSIGNED, ENCOUNTER_WITHOUT_PATIENT, ENCOUNTER_UNKNOWN_PATIENT],
            ['enc-none', 'enc-unknown'],
        );

        const previews = await loader.loadRecent(1);

        expect(previews.map((preview) => preview.uuid)).toEqual(['enc-none']);
    });

    it('keeps the generic subject label when no patient is attached', async () => {
        const { loader } = makeLoader();

        const previews = await loader.loadRecent(5);

        expect(previews[1].subject).toBeNull();
        expect(previews[1].excerpt).toBe('');
    });

    it('keeps the generic subject label when the attached patient is unknown', async () => {
        const { loader } = makeLoader();

        const previews = await loader.loadRecent(5);

        expect(previews[2].subject).toBeNull();
    });
});

describe('EncounterPreviewLoader display ranks', () => {
    it('names a patient by its persisted display rank rather than its creation order', async () => {
        const ranked = [
            new Patient({ uuid: 'patient-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z'), displayRank: 3 }),
            new Patient({ uuid: 'patient-new', createdAt: dayjs.utc('2026-02-01T10:00:00Z'), displayRank: 1 }),
        ];
        const encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-ranked', patientId: 'patient-old' });
        const loader = buildLoader(
            {
                findAllNewestFirst: jest.fn().mockResolvedValue([encounter]),
                findTranscription: jest.fn().mockResolvedValue(null),
            } as unknown as EncounterRepository,
            { findAllInCreationOrder: jest.fn().mockResolvedValue(ranked) } as unknown as PatientRepository,
            makeDiarisedQueueItems(['enc-ranked']) as unknown as QueueItemRepository,
        );

        const previews = await loader.loadRecent(1);

        expect(previews[0].subject).toEqual(new NumberedPatient('patient-old', 3));
    });
});

describe('EncounterPreviewLoader memorable labels', () => {
    it('names a labelled patient by its memorable label and keys its colour by patient uuid', async () => {
        const labelled = new Patient({
            uuid: 'patient-new',
            createdAt: dayjs.utc('2026-02-01T10:00:00Z'),
            memorableLabel: 'The Wolf Man',
        });
        const loader = buildLoader(
            {
                findAllNewestFirst: jest.fn().mockResolvedValue([ENCOUNTER_ASSIGNED]),
                findTranscription: jest.fn().mockResolvedValue(null),
            } as unknown as EncounterRepository,
            {
                findAllInCreationOrder: jest.fn().mockResolvedValue([PATIENT_OLD, labelled]),
            } as unknown as PatientRepository,
            makeDiarisedQueueItems(['enc-assigned']) as unknown as QueueItemRepository,
        );

        const previews = await loader.loadRecent(1);

        expect(previews[0].subject).toEqual(new NamedPatient('patient-new', 'The Wolf Man'));
    });
});

describe('EncounterPreviewLoader.loadAll', () => {
    it('reads every diarised encounter without a limit', async () => {
        const { loader, findAllNewestFirst } = makeLoader();

        const previews = await loader.loadAll();

        expect(findAllNewestFirst).toHaveBeenCalled();
        expect(previews).toHaveLength(3);
    });

    it('skips the encounters whose speaker attribution did not complete', async () => {
        const { loader } = makeLoader(undefined, ['enc-none']);

        const previews = await loader.loadAll();

        expect(previews.map((preview) => preview.uuid)).toEqual(['enc-none']);
    });
});
