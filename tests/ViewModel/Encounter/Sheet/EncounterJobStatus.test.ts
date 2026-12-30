import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProcessingStatusKind } from '@/Pipeline';
import { EncounterJobStatus, EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeItem = (step: StepKey, status: QueueItemStatus): QueueItem =>
    new QueueItem({ encounterId: ENCOUNTER_UUID, step, cursorUnit: CursorUnit.BlockIndex, status });

describe('EncounterJobStatus.fromQueueItems', () => {
    it('finds no summary job when the queue carries no summary item', () => {
        const queue = EncounterJobStatus.fromQueueItems([makeItem(StepKey.Asr, QueueItemStatus.Completed)], false);

        expect(queue.summaryJob).toBe(EncounterSummaryJobState.Missing);
    });

    it('reads a pending summary item as a queued summary job', () => {
        const queue = EncounterJobStatus.fromQueueItems([makeItem(StepKey.EncounterSummary, QueueItemStatus.Pending)], false);

        expect(queue.summaryJob).toBe(EncounterSummaryJobState.Queued);
    });

    it('keeps a failed summary job with retries left queued', () => {
        const failed = makeItem(StepKey.EncounterSummary, QueueItemStatus.Failed);
        const queue = EncounterJobStatus.fromQueueItems([failed], false);

        expect(queue.summaryJob).toBe(EncounterSummaryJobState.Queued);
    });

    it('marks a failed summary job out of retries as exhausted', () => {
        const failed = makeItem(StepKey.EncounterSummary, QueueItemStatus.Failed);
        failed.setNbRetries(failed.getMaxRetries());
        const queue = EncounterJobStatus.fromQueueItems([failed], false);

        expect(queue.summaryJob).toBe(EncounterSummaryJobState.Exhausted);
    });

    it('carries the processing status, the readiness and the audio destruction it was given', () => {
        const items = [
            makeItem(StepKey.Asr, QueueItemStatus.Completed),
            makeItem(StepKey.SpeakerAttribution, QueueItemStatus.Completed),
        ];
        const queue = EncounterJobStatus.fromQueueItems(items, true);

        expect(queue.status).toBe(EncounterProcessingStatusKind.Transcribed);
        expect(queue.readiness.isReadable).toBe(true);
        expect(queue.isAudioDestroyed).toBe(true);
    });

    it('keeps the audio flag off while the audio still lives on disk', () => {
        expect(EncounterJobStatus.fromQueueItems([], false).isAudioDestroyed).toBe(false);
    });
});
