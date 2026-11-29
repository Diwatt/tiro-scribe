import { Timer } from '@/Util/Timer';

describe('Timer', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('sleep resolves after the given milliseconds', async () => {
        jest.useFakeTimers();

        const promise = Timer.sleep(1234);
        jest.advanceTimersByTime(1233);
        let resolved = false;
        promise.then(() => (resolved = true));
        // not yet
        expect(resolved).toBe(false);

        jest.advanceTimersByTime(1);
        await promise; // now should resolve
        expect(resolved).toBe(true);
    });
});
