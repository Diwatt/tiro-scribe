import type { NativeBackgroundExecution, ReleasedEventPayload } from 'background-execution';
import { ExecutionGrant, ReleaseCause } from 'background-execution';

describe('ExecutionGrant', () => {
    const makeNative = () => {
        const releasedListeners: Array<(payload: ReleasedEventPayload) => void> = [];
        const native: NativeBackgroundExecution = {
            request: jest.fn(async () => undefined),
            updateProgress: jest.fn(async () => undefined),
            release: jest.fn(async () => undefined),
            requestNotificationPermission: jest.fn(async () => ({ granted: false })),
            addListener: jest.fn((_event: 'released', listener: (payload: ReleasedEventPayload) => void) => {
                releasedListeners.push(listener);

                return { remove: jest.fn() };
            }),
        };

        return {
            native,
            emitReleased: (cause: string, reason: string) => {
                for (const listener of [...releasedListeners]) {
                    listener({ cause, reason });
                }
            },
        };
    };

    it('one native release, one ending: a second one is dropped', () => {
        const { native, emitReleased } = makeNative();
        const grant = new ExecutionGrant(native);
        const endings: string[] = [];
        grant.onReleased((release) => endings.push(`${release.cause}/${release.reason}`));

        emitReleased(ReleaseCause.ReleasedBySystem, 'timeout');
        emitReleased(ReleaseCause.ReleasedByApp, 'queue_empty');

        expect(endings).toEqual([`${ReleaseCause.ReleasedBySystem}/timeout`]);
        expect(grant.isReleased).toBe(true);
    });

    it('a late subscriber receives the ending the grant really met', () => {
        const { native, emitReleased } = makeNative();
        const grant = new ExecutionGrant(native);
        emitReleased(ReleaseCause.ReleasedBySystem, 'timeout');

        const received: string[] = [];
        grant.onReleased((release) => received.push(`${release.cause}/${release.reason}`));

        expect(received).toEqual([`${ReleaseCause.ReleasedBySystem}/timeout`]);
    });

    it('release() on an already released grant hands nothing back again', async () => {
        const { native, emitReleased } = makeNative();
        const grant = new ExecutionGrant(native);
        emitReleased(ReleaseCause.ReleasedBySystem, 'timeout');

        await grant.release();

        expect(native.release).not.toHaveBeenCalled();
    });

    it('updateProgress on a released grant throws', async () => {
        const { native, emitReleased } = makeNative();
        const grant = new ExecutionGrant(native);
        emitReleased(ReleaseCause.ReleasedByApp, 'queue_empty');

        await expect(
            grant.updateProgress({ title: 't', completedUnits: 1, totalUnits: 3 }),
        ).rejects.toThrow('This execution grant is already released.');
    });
});
