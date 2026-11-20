/**
 * QueueStatus derivation: the queue decides the encounter's processing state.
 * An empty queue waits; every item Completed is transcribed (never inferred
 * from a Transcription row); a running claim or a partially processed chain
 * is processing; everything else waits.
 */

import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';
import { QueueStatus, QueueStatusKind } from '@/Pipeline';

const makeItem = (status: QueueItemStatus, step: StepKey = StepKey.Vad): QueueItem =>
    new QueueItem({ encounterId: 'enc-1', step, status });

describe('QueueStatus', () => {
    it('an empty queue waits: the items are not created yet', () => {
        expect(QueueStatus.derive([]).kind).toBe(QueueStatusKind.Waiting);
    });

    it('every item Completed is transcribed', () => {
        const items = [
            makeItem(QueueItemStatus.Completed, StepKey.Vad),
            makeItem(QueueItemStatus.Completed, StepKey.Windowing),
            makeItem(QueueItemStatus.Completed, StepKey.Asr),
        ];

        expect(QueueStatus.derive(items).isTranscribed).toBe(true);
        expect(QueueStatus.derive(items).isProcessing).toBe(false);
    });

    it('a running claim is processing', () => {
        const items = [makeItem(QueueItemStatus.Pending), makeItem(QueueItemStatus.Running, StepKey.Asr)];

        expect(QueueStatus.derive(items).isProcessing).toBe(true);
        expect(QueueStatus.derive(items).isTranscribed).toBe(false);
    });

    it('a partially processed chain is processing, never transcribed', () => {
        const items = [
            makeItem(QueueItemStatus.Completed, StepKey.Vad),
            makeItem(QueueItemStatus.Pending, StepKey.Windowing),
            makeItem(QueueItemStatus.Pending, StepKey.Asr),
        ];

        expect(QueueStatus.derive(items).isProcessing).toBe(true);
        expect(QueueStatus.derive(items).isTranscribed).toBe(false);
    });

    it('a queue of untouched or failed items waits', () => {
        const items = [makeItem(QueueItemStatus.Pending), makeItem(QueueItemStatus.Failed, StepKey.Asr)];

        expect(QueueStatus.derive(items).isWaiting).toBe(true);
        expect(QueueStatus.derive(items).isTranscribed).toBe(false);
    });
});
