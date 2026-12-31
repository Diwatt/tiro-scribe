import { Container } from '@/Core/Container';
import { ActivityStatus } from '@/Entity';
import { ActivityBarState } from '@/ViewModel/Activity/ActivityBarState';


describe('ActivityBarState', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        // Register a fresh instance so Container.get(ActivityBarState) works in each test
        Container.register(ActivityBarState, () => new ActivityBarState(), true);
        Container.get(ActivityBarState).reset();
    });


    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('new ActivityBarState instance should work independently', () => {
        const inst = new ActivityBarState();
        inst.setStatus(ActivityStatus.Pending, 'x');
        expect(inst.getStatus()).toBe(ActivityStatus.Pending);
    });

    it('auto-hides pending status when autoHideAfterMs is provided', async () => {
        Container.get(ActivityBarState).setStatus(ActivityStatus.Pending, 'working', undefined, 1000);
        // allow any microtask/timer used by the observable to complete
        await Promise.resolve();
        expect(Container.get(ActivityBarState).getStatus()).toBe(ActivityStatus.Pending);
        jest.advanceTimersByTime(1000);
        expect(Container.get(ActivityBarState).getStatus()).toBe(ActivityStatus.Ready);
    });

    it('auto-hides success status when autoHideAfterMs is provided', async () => {
        Container.get(ActivityBarState).setStatus(ActivityStatus.Success, 'done', undefined, 2000);
        await Promise.resolve();
        expect(Container.get(ActivityBarState).getStatus()).toBe(ActivityStatus.Success);
        jest.advanceTimersByTime(2000);
        expect(Container.get(ActivityBarState).getStatus()).toBe(ActivityStatus.Ready);
    });
});
