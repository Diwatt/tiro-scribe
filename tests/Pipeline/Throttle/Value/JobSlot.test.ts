import { PipelineException } from '@/Exception';
import { Pace } from '@/Pipeline/Throttle/Pace/Value/Pace';
import { JobSlot, JobSlotPhase } from '@/Pipeline/Throttle/Value/JobSlot';

describe('JobSlot', () => {
    it('starts free with no running job', () => {
        const slot = JobSlot.free();

        expect(slot.phase).toBe(JobSlotPhase.Free);
        expect(slot.runningPace).toBeNull();
        expect(() => slot.assertFree()).not.toThrow();
    });

    it('walks the happy path: reserving, running, free', () => {
        const running = JobSlot.free().withReserving().withRunning(Pace.Gentle);
        const free = running.withFree();

        expect(running.phase).toBe(JobSlotPhase.Running);
        expect(running.getRunningPace()).toBe(Pace.Gentle);
        expect(free.phase).toBe(JobSlotPhase.Free);
        expect(free.runningPace).toBeNull();
    });

    it('refuses a second request while a job is reserved or running (fail-fast)', () => {
        const reserving = JobSlot.free().withReserving();
        const running = reserving.withRunning(Pace.Normal);

        expect(() => reserving.assertFree()).toThrow(PipelineException);
        expect(() => reserving.withReserving()).toThrow(PipelineException);
        expect(() => running.assertFree()).toThrow(PipelineException);
        expect(() => running.withReserving()).toThrow(PipelineException);
    });

    it('refuses a running transition or a report from a job that never ran', () => {
        expect(() => JobSlot.free().withRunning(Pace.Normal)).toThrow(PipelineException);
        expect(() => JobSlot.free().getRunningPace()).toThrow(PipelineException);
        expect(() => JobSlot.free().withReserving().getRunningPace()).toThrow(PipelineException);
    });

    it('the end of a pass frees the slot from any phase', () => {
        const reserving = JobSlot.free().withReserving();
        const running = reserving.withRunning(Pace.Normal);

        for (const slot of [JobSlot.free(), reserving, running]) {
            const ended = slot.withFree();

            expect(ended.phase).toBe(JobSlotPhase.Free);
            expect(ended.runningPace).toBeNull();
        }
    });

    it('never mutates: every transition answers a new slot', () => {
        const free = JobSlot.free();
        free.withReserving().withRunning(Pace.Full).withFree();

        expect(free.phase).toBe(JobSlotPhase.Free);
        expect(free.runningPace).toBeNull();
    });
});
