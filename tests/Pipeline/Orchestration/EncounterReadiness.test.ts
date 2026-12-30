import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterReadiness } from '@/Pipeline';

const makeItem = (step: StepKey, status: QueueItemStatus): QueueItem =>
    new QueueItem({ encounterId: 'encounter-1', step, status });

const readableItems = (): QueueItem[] => [
    makeItem(StepKey.Asr, QueueItemStatus.Completed),
    makeItem(StepKey.SpeakerAttribution, QueueItemStatus.Completed),
];

describe('EncounterReadiness', () => {
    it('is readable once the transcript and the speakers are whole', () => {
        expect(EncounterReadiness.fromQueueItems(readableItems()).isReadable).toBe(true);
    });

    it('is not readable while the transcript is still running', () => {
        const items = [
            makeItem(StepKey.Asr, QueueItemStatus.Running),
            makeItem(StepKey.SpeakerAttribution, QueueItemStatus.Completed),
        ];

        expect(EncounterReadiness.fromQueueItems(items).isReadable).toBe(false);
    });

    it('is not readable while the speakers are not attributed', () => {
        const items = [
            makeItem(StepKey.Asr, QueueItemStatus.Completed),
            makeItem(StepKey.SpeakerAttribution, QueueItemStatus.Pending),
        ];

        expect(EncounterReadiness.fromQueueItems(items).isReadable).toBe(false);
    });

    it('is not readable on an empty queue', () => {
        expect(EncounterReadiness.fromQueueItems([]).isReadable).toBe(false);
    });

    it('is readable while the voice measurement is still pending', () => {
        const items = [...readableItems(), makeItem(StepKey.Prosody, QueueItemStatus.Pending)];
        const readiness = EncounterReadiness.fromQueueItems(items);

        expect(readiness.isReadable).toBe(true);
        expect(readiness.isVoiceMeasured).toBe(false);
    });

    it('counts the analysis complete once the voice is measured and nothing is queued', () => {
        const items = [...readableItems(), makeItem(StepKey.Prosody, QueueItemStatus.Completed)];
        const readiness = EncounterReadiness.fromQueueItems(items);

        expect(readiness.isVoiceMeasured).toBe(true);
        expect(readiness.isSummaryWritten).toBe(true);
        expect(readiness.isAnalysisComplete).toBe(true);
    });

    it('keeps a queued summary pending until it completes', () => {
        const items = [
            ...readableItems(),
            makeItem(StepKey.Prosody, QueueItemStatus.Completed),
            makeItem(StepKey.EncounterSummary, QueueItemStatus.Pending),
        ];
        const readiness = EncounterReadiness.fromQueueItems(items);

        expect(readiness.isSummaryWritten).toBe(false);
        expect(readiness.isAnalysisComplete).toBe(false);
    });

    it('counts a completed summary as written', () => {
        const items = [
            ...readableItems(),
            makeItem(StepKey.Prosody, QueueItemStatus.Completed),
            makeItem(StepKey.EncounterSummary, QueueItemStatus.Completed),
        ];

        expect(EncounterReadiness.fromQueueItems(items).isAnalysisComplete).toBe(true);
    });

    it('reports one step completion on its own', () => {
        const items = [makeItem(StepKey.Asr, QueueItemStatus.Completed)];

        expect(EncounterReadiness.isStepComplete(items, StepKey.Asr)).toBe(true);
        expect(EncounterReadiness.isStepComplete(items, StepKey.Prosody)).toBe(false);
    });
});
