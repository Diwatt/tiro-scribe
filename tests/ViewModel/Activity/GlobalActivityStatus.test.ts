import { Container } from '@/Core/Container';
import { ActivityStatus } from '@/Entity';
import { GlobalActivityStatus } from '@/ViewModel/Activity/GlobalActivityStatus';


describe('GlobalActivityStatus', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        // Register a fresh instance so Container.get(GlobalActivityStatus) works in each test
        Container.register(GlobalActivityStatus, () => new GlobalActivityStatus(), true);
        Container.get(GlobalActivityStatus).reset();
    });


    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('new GlobalActivityStatus instance should work independently', () => {
        const inst = new GlobalActivityStatus();
        inst.setStatus(ActivityStatus.Pending, 'x');
        expect(inst.getStatus()).toBe(ActivityStatus.Pending);
    });

    it('auto-hides pending status when autoHideAfterMs is provided', async () => {
        Container.get(GlobalActivityStatus).setStatus(ActivityStatus.Pending, 'working', undefined, 1000);
        // allow any microtask/timer used by the observable to complete
        await Promise.resolve();
        expect(Container.get(GlobalActivityStatus).getStatus()).toBe(ActivityStatus.Pending);
        jest.advanceTimersByTime(1000);
        expect(Container.get(GlobalActivityStatus).getStatus()).toBe(ActivityStatus.Ready);
    });

    it('auto-hides success status when autoHideAfterMs is provided', async () => {
        Container.get(GlobalActivityStatus).setStatus(ActivityStatus.Success, 'done', undefined, 2000);
        await Promise.resolve();
        expect(Container.get(GlobalActivityStatus).getStatus()).toBe(ActivityStatus.Success);
        jest.advanceTimersByTime(2000);
        expect(Container.get(GlobalActivityStatus).getStatus()).toBe(ActivityStatus.Ready);
    });
});
