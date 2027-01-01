import { SearchQueue } from '@/ViewModel/PatientSearch/SearchQueue';

describe('SearchQueue', () => {
    it('runs the searches one after the other', async () => {
        const queue = new SearchQueue();
        const order: string[] = [];
        let releaseFirst: () => void = () => undefined;
        let notifyStarted: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            releaseFirst = resolve;
        });
        const started = new Promise<void>((resolve) => {
            notifyStarted = resolve;
        });
        const first = queue.run(async (attemptNumber) => {
            order.push(`start ${attemptNumber}`);
            notifyStarted();
            await gate;
            order.push(`end ${attemptNumber}`);
        });
        await started;

        const second = queue.run(async (attemptNumber) => {
            order.push(`start ${attemptNumber}`);
        });
        releaseFirst();
        await Promise.all([first, second]);

        expect(order).toEqual(['start 1', 'end 1', 'start 2']);
    });

    it('drops a run overtaken before it starts', async () => {
        const queue = new SearchQueue();
        const runs: number[] = [];
        let releaseFirst: () => void = () => undefined;
        let notifyStarted: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            releaseFirst = resolve;
        });
        const started = new Promise<void>((resolve) => {
            notifyStarted = resolve;
        });
        const first = queue.run(async (attemptNumber) => {
            runs.push(attemptNumber);
            notifyStarted();
            await gate;
        });
        await started;

        const overtaken = queue.run(async (attemptNumber) => {
            runs.push(attemptNumber);
        });
        const latest = queue.run(async (attemptNumber) => {
            runs.push(attemptNumber);
        });
        releaseFirst();
        await Promise.all([first, overtaken, latest]);

        expect(runs).toEqual([1, 3]);
    });

    it('marks only the latest run as current and drops it on cancel', async () => {
        const queue = new SearchQueue();
        const currents: boolean[] = [];

        await queue.run(async (attemptNumber) => {
            currents.push(queue.isCurrent(attemptNumber));
            queue.cancel();
            currents.push(queue.isCurrent(attemptNumber));
        });

        expect(currents).toEqual([true, false]);
    });
});
