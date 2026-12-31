/**
 * EncounterProcessingStatus derivation: the queue decides the encounter's processing state.
 * An empty queue waits; every item Completed is transcribed (never inferred
 * from a Transcription row); a running reservation or a partially processed
 * chain is processing; everything else waits.
 */

import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProcessingStatus, EncounterProcessingStatusKind } from '@/Pipeline';

const makeItem = (status: QueueItemStatus, step: StepKey = StepKey.Vad): QueueItem =>
    new QueueItem({ encounterId: 'enc-1', step, status });

describe('EncounterProcessingStatus', () => {
    it('an empty queue waits: the items are not created yet', () => {
        expect(EncounterProcessingStatus.fromQueueItems([]).kind).toBe(EncounterProcessingStatusKind.Waiting);
    });

    it('every item Completed is transcribed', () => {
        const items = [
            makeItem(QueueItemStatus.Completed, StepKey.Vad),
            makeItem(QueueItemStatus.Completed, StepKey.AsrSegmentPlanning),
            makeItem(QueueItemStatus.Completed, StepKey.Asr),
        ];

        expect(EncounterProcessingStatus.fromQueueItems(items).isTranscribed).toBe(true);
        expect(EncounterProcessingStatus.fromQueueItems(items).isProcessing).toBe(false);
    });

    it('a running reservation is processing', () => {
        const items = [makeItem(QueueItemStatus.Pending), makeItem(QueueItemStatus.Running, StepKey.Asr)];

        expect(EncounterProcessingStatus.fromQueueItems(items).isProcessing).toBe(true);
        expect(EncounterProcessingStatus.fromQueueItems(items).isTranscribed).toBe(false);
    });

    it('a partially processed chain is processing, never transcribed', () => {
        const items = [
            makeItem(QueueItemStatus.Completed, StepKey.Vad),
            makeItem(QueueItemStatus.Pending, StepKey.AsrSegmentPlanning),
            makeItem(QueueItemStatus.Pending, StepKey.Asr),
        ];

        expect(EncounterProcessingStatus.fromQueueItems(items).isProcessing).toBe(true);
        expect(EncounterProcessingStatus.fromQueueItems(items).isTranscribed).toBe(false);
    });

    it('a queue of untouched or failed items waits', () => {
        const items = [makeItem(QueueItemStatus.Pending), makeItem(QueueItemStatus.Failed, StepKey.Asr)];

        expect(EncounterProcessingStatus.fromQueueItems(items).isWaiting).toBe(true);
        expect(EncounterProcessingStatus.fromQueueItems(items).isTranscribed).toBe(false);
    });
});
