jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, QueueItem, QueueItemStatus, StepKey } from '@/Entity';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterReadinessReader } from '@/Service/EncounterReadinessReader';

dayjs.extend(utc);

const ENCOUNTER_A = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-a' });
const ENCOUNTER_B = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-b' });
const ENCOUNTER_C = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-c' });

const readableItem = (encounterId: string, step: StepKey): QueueItem =>
    new QueueItem({ encounterId, step, status: QueueItemStatus.Completed });

const makeReader = (items: readonly QueueItem[]) => {
    const queueItemRepository = {
        findByEncounters: jest.fn(async () => [...items]),
    };
    const reader = new EncounterReadinessReader(queueItemRepository as unknown as QueueItemRepository);

    return { reader, queueItemRepository };
};

describe('EncounterReadinessReader.readAll', () => {
    it('reads every encounter in one queue query', async () => {
        const { reader, queueItemRepository } = makeReader([]);

        await reader.readAll([ENCOUNTER_A, ENCOUNTER_B]);

        expect(queueItemRepository.findByEncounters).toHaveBeenCalledWith(['enc-a', 'enc-b']);
    });

    it('marks an encounter readable once its transcript and speakers are whole', async () => {
        const { reader } = makeReader([
            readableItem('enc-a', StepKey.Asr),
            readableItem('enc-a', StepKey.SpeakerAttribution),
        ]);

        const readinessById = await reader.readAll([ENCOUNTER_A]);

        expect(readinessById.get('enc-a')?.isReadable).toBe(true);
    });

    it('leaves an encounter with pending passes unreadable', async () => {
        const { reader } = makeReader([
            readableItem('enc-a', StepKey.Asr),
            new QueueItem({ encounterId: 'enc-a', step: StepKey.SpeakerAttribution, status: QueueItemStatus.Pending }),
        ]);

        const readinessById = await reader.readAll([ENCOUNTER_A]);

        expect(readinessById.get('enc-a')?.isReadable).toBe(false);
    });

    it('keeps each encounter on its own queue items and defaults an itemless one to unreadable', async () => {
        const { reader } = makeReader([
            readableItem('enc-a', StepKey.Asr),
            readableItem('enc-a', StepKey.SpeakerAttribution),
            readableItem('enc-b', StepKey.Asr),
        ]);

        const readinessById = await reader.readAll([ENCOUNTER_A, ENCOUNTER_B, ENCOUNTER_C]);

        expect(readinessById.get('enc-a')?.isReadable).toBe(true);
        expect(readinessById.get('enc-b')?.isReadable).toBe(false);
        expect(readinessById.get('enc-c')?.isReadable).toBe(false);
    });
});
