import { ExecutionGrant, type NativeBackgroundExecution, type ReleasedEventPayload } from '../src/ExecutionGrant';
import { ReleaseCause } from '../src/ReleaseCause';

const PROGRESS = { title: '2 encounters left', completedUnits: 1, totalUnits: 3 };

const makeGrant = () => {
    let releasedListener: ((payload: ReleasedEventPayload) => void) | null = null;
    const subscription = { remove: jest.fn() };
    const native: NativeBackgroundExecution = {
        request: jest.fn(async () => undefined),
        updateProgress: jest.fn(async () => undefined),
        release: jest.fn(async () => undefined),
        requestNotificationPermission: jest.fn(async () => ({ granted: true })),
        addListener: jest.fn((_event: 'released', listener: (payload: ReleasedEventPayload) => void) => {
            releasedListener = listener;

            return subscription;
        }),
    };
    const grant = new ExecutionGrant(native);

    return {
        grant,
        native,
        subscription,
        fireReleased: (payload: ReleasedEventPayload) => releasedListener?.(payload),
    };
};

describe('ExecutionGrant', () => {
    it('subscribes to the native released event at construction', () => {
        const { native } = makeGrant();

        expect(native.addListener).toHaveBeenCalledWith('released', expect.any(Function));
    });

    it('delegates progress updates before the release', async () => {
        const { grant, native } = makeGrant();

        await grant.updateProgress(PROGRESS);

        expect(native.updateProgress).toHaveBeenCalledWith(PROGRESS);
        expect(grant.isReleased).toBe(false);
    });

    it('rejects progress updates once released', async () => {
        const { grant, native, fireReleased } = makeGrant();
        fireReleased({ cause: 'released_by_system', reason: 'timeout' });

        await expect(grant.updateProgress(PROGRESS)).rejects.toThrow('already released');
        expect(native.updateProgress).not.toHaveBeenCalled();
    });

    it('delegates the release to the native side once, then mirrors the ending', async () => {
        const { grant, native, fireReleased } = makeGrant();

        await grant.release();
        fireReleased({ cause: 'released_by_app', reason: 'queue_empty' });
        await grant.release();

        expect(native.release).toHaveBeenCalledTimes(1);
        expect(grant.isReleased).toBe(true);
    });

    it('notifies the subscribers exactly once, with the first ending', () => {
        const { grant, fireReleased } = makeGrant();
        const listener = jest.fn();
        grant.onReleased(listener);

        fireReleased({ cause: 'released_by_system', reason: 'timeout' });
        fireReleased({ cause: 'released_by_app', reason: 'queue_empty' });

        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith({ cause: ReleaseCause.ReleasedBySystem, reason: 'timeout' });
    });

    it('does not notify an unsubscribed listener', () => {
        const { grant, fireReleased } = makeGrant();
        const listener = jest.fn();
        const unsubscribe = grant.onReleased(listener);
        unsubscribe();

        fireReleased({ cause: 'released_by_app', reason: 'queue_empty' });

        expect(listener).not.toHaveBeenCalled();
    });

    it('hands the real ending to a late subscriber', () => {
        const { grant, fireReleased } = makeGrant();
        fireReleased({ cause: 'released_by_system', reason: 'expired' });
        const listener = jest.fn();

        grant.onReleased(listener);

        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith({ cause: ReleaseCause.ReleasedBySystem, reason: 'expired' });
    });

    it('dispose removes the native subscription', () => {
        const { grant, subscription } = makeGrant();

        grant.dispose();

        expect(subscription.remove).toHaveBeenCalledTimes(1);
    });
});
