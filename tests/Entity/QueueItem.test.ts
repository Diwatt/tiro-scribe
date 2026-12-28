/**
 * QueueItem entity behavior tests against the real decorated class.
 * isProcessable branches follow "1 if = 1 test".
 *
 * Retry policy: the entity reads its own `maxRetries` column (default 3,
 * overridable per item via setMaxRetries).
 */

import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { PipelineStage } from '@/Entity/Value/PipelineStage';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';

jest.mock('@/Core/AppLogger', () => {
    const mockLogger = {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    };
    return {
        AppLogger: mockLogger,
    };
});

/** Default of the QueueItem.maxRetries column (defineEntity default). */
const DEFAULT_MAX_RETRIES = 3;

describe('QueueItem', () => {
    describe('constructor defaults', () => {
        it('creates a pending vad item in the default execution mode', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });

            expect(item.getEncounterId()).toBe('encounter-1');
            expect(item.getStatus()).toBe(QueueItemStatus.Pending);
            expect(item.getPipelineStage()).toBe(PipelineStage.Waiting);
            expect(item.getStep()).toBe(StepKey.Vad);
            expect(item.getCursorUnit()).toBe(CursorUnit.Ms);
            expect(item.getExecutionMode()).toBe(ExecutionMode.Background);
            expect(item.getModelVersion()).toBe('');
            expect(item.getNbRetries()).toBe(0);
            expect(item.getMaxRetries()).toBe(DEFAULT_MAX_RETRIES);
        });
    });

    describe('createForStep', () => {
        it('binds the encounter, the step, its cursor unit and the execution mode', () => {
            const item = QueueItem.createForStep(
                'encounter-1',
                '/audio/chunk-1.dat',
                StepKey.Asr,
                CursorUnit.SegmentIndex,
                ExecutionMode.Background,
            );

            expect(item.getEncounterId()).toBe('encounter-1');
            expect(item.getEncryptedAudioPath()).toBe('/audio/chunk-1.dat');
            expect(item.getStep()).toBe(StepKey.Asr);
            expect(item.getCursorUnit()).toBe(CursorUnit.SegmentIndex);
            expect(item.getExecutionMode()).toBe(ExecutionMode.Background);
            expect(item.getProcessingOffset()).toBe(0);
            expect(item.getModelVersion()).toBe('');
        });
    });

    describe('isProcessable', () => {
        it('returns true while the item is pending', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });

            expect(item.isProcessable).toBe(true);
        });

        it('returns true for a failed item below the retry limit', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setStatus(QueueItemStatus.Failed);
            item.setNbRetries(DEFAULT_MAX_RETRIES - 1);

            expect(item.isProcessable).toBe(true);
        });

        it('returns false for a failed item that reached the retry limit', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setStatus(QueueItemStatus.Failed);
            item.setNbRetries(DEFAULT_MAX_RETRIES);

            expect(item.isProcessable).toBe(false);
        });

        it('returns false for a running item', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setStatus(QueueItemStatus.Running);

            expect(item.isProcessable).toBe(false);
        });

        it('returns false for a completed item', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setStatus(QueueItemStatus.Completed);

            expect(item.isProcessable).toBe(false);
        });

        it('returns false for a paused item', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setStatus(QueueItemStatus.Paused);

            expect(item.isProcessable).toBe(false);
        });

        it('honours the item maxRetries policy above the default limit', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setStatus(QueueItemStatus.Failed);
            item.setNbRetries(3);
            item.setMaxRetries(5);

            expect(item.isProcessable).toBe(true);
        });

        it('stops retrying earlier when the item maxRetries is lower than the default', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setStatus(QueueItemStatus.Failed);
            item.setNbRetries(2);
            item.setMaxRetries(1);

            expect(item.isProcessable).toBe(false);
        });
    });

    describe('setPipelineStage', () => {
        it('stores the stage returned by getPipelineStage', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });

            item.setPipelineStage(PipelineStage.Transcribing);

            expect(item.getPipelineStage()).toBe(PipelineStage.Transcribing);
        });
    });

    describe('setErrorMessage', () => {
        it('stores the message returned by getErrorMessage', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });

            item.setErrorMessage('transcription failed');

            expect(item.getErrorMessage()).toBe('transcription failed');
        });
    });

    describe('reserve', () => {
        it('takes the item Running and clears the stale error', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setErrorMessage('stale failure');

            item.reserve();

            expect(item.getStatus()).toBe(QueueItemStatus.Running);
            expect(item.getErrorMessage()).toBe('');
        });
    });

    describe('release', () => {
        it('returns the reserved item to Pending', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.reserve();

            item.release();

            expect(item.getStatus()).toBe(QueueItemStatus.Pending);
        });
    });

    describe('checkpoint', () => {
        it('completes the item when the step is complete', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });

            item.checkpoint(3, 'asr@1', true);

            expect(item.getProcessingOffset()).toBe(3);
            expect(item.getModelVersion()).toBe('asr@1');
            expect(item.getStatus()).toBe(QueueItemStatus.Completed);
        });

        it('keeps the item pending when the step still has work', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });
            item.setStatus(QueueItemStatus.Running);

            item.checkpoint(3, 'asr@1', false);

            expect(item.getProcessingOffset()).toBe(3);
            expect(item.getStatus()).toBe(QueueItemStatus.Pending);
        });
    });

    describe('markAsFailed', () => {
        it('fails the item with the message and consumes one retry', () => {
            const item = new QueueItem({ encounterId: 'encounter-1' });

            item.markAsFailed('segment read failed');

            expect(item.getStatus()).toBe(QueueItemStatus.Failed);
            expect(item.getErrorMessage()).toBe('segment read failed');
            expect(item.getNbRetries()).toBe(1);
        });
    });
});
