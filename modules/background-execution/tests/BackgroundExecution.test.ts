jest.mock('expo-modules-core', () => ({
    requireNativeModule: jest.fn(),
}));

import { requireNativeModule } from 'expo-modules-core';
import { BackgroundExecution } from '../src/BackgroundExecution';
import type { NativeBackgroundExecution, ReleasedEventPayload } from '../src/ExecutionGrant';
import { ExecutionRequestException } from '../src/ExecutionRequestException';

const OPTIONS = { title: '3 encounters left', totalUnits: 3 };

const makeNative = () => {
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

    return {
        native,
        subscription,
        fireReleased: (payload: ReleasedEventPayload) => releasedListener?.(payload),
    };
};

describe('BackgroundExecution', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (requireNativeModule as jest.Mock).mockReset();
    });

    it('requests the grant through the native module and returns it', async () => {
        const { native } = makeNative();
        (requireNativeModule as jest.Mock).mockReturnValue(native);
        const execution = new BackgroundExecution();

        const grant = await execution.request(OPTIONS);

        expect(native.request).toHaveBeenCalledWith(OPTIONS);
        expect(grant.isReleased).toBe(false);
    });

    it('returns the active grant without a second native request', async () => {
        const { native } = makeNative();
        (requireNativeModule as jest.Mock).mockReturnValue(native);
        const execution = new BackgroundExecution();

        const first = await execution.request(OPTIONS);
        const second = await execution.request(OPTIONS);

        expect(second).toBe(first);
        expect(native.request).toHaveBeenCalledTimes(1);
        expect(requireNativeModule).toHaveBeenCalledTimes(1);
    });

    it('disposes the previous grant and requests anew once it ended', async () => {
        const { native, subscription, fireReleased } = makeNative();
        (requireNativeModule as jest.Mock).mockReturnValue(native);
        const execution = new BackgroundExecution();

        const first = await execution.request(OPTIONS);
        fireReleased({ cause: 'released_by_app', reason: 'queue_empty' });
        const second = await execution.request(OPTIONS);

        expect(second).not.toBe(first);
        expect(subscription.remove).toHaveBeenCalledTimes(1);
        expect(native.request).toHaveBeenCalledTimes(2);
    });

    it.each([
        ['REQUEST_TIMEOUT', 'timeout'],
        ['SERVICE_FAILED', 'serviceFailed'],
        ['START_FAILED', 'refused'],
        ['REQUEST_IN_FLIGHT', 'refused'],
        ['SOMETHING_ELSE', 'refused'],
    ])('maps the %s rejection code to the %s reason and hands the grant back', async (code, reason) => {
        const { native, subscription } = makeNative();
        (requireNativeModule as jest.Mock).mockReturnValue(native);
        const execution = new BackgroundExecution();
        const failure = Object.assign(new Error('native boom'), { code });
        native.request = jest.fn(async () => {
            throw failure;
        });

        await expect(execution.request(OPTIONS)).rejects.toMatchObject({
            name: 'ExecutionRequestException',
            message: 'native boom',
            reason,
        });
        expect(subscription.remove).toHaveBeenCalledTimes(1);
        expect(native.release).toHaveBeenCalledTimes(1);
    });

    it('maps a non-coded rejection to the refused reason with its message', async () => {
        const { native } = makeNative();
        (requireNativeModule as jest.Mock).mockReturnValue(native);
        const execution = new BackgroundExecution();
        native.request = jest.fn(async () => {
            throw 'plain failure';
        });

        await expect(execution.request(OPTIONS)).rejects.toMatchObject({
            name: 'ExecutionRequestException',
            message: 'plain failure',
            reason: 'refused',
        });
    });

    it('surfaces a missing native module instead of swallowing it', async () => {
        (requireNativeModule as jest.Mock).mockImplementation(() => {
            throw new Error('Cannot find native module');
        });
        const execution = new BackgroundExecution();

        await expect(execution.request(OPTIONS)).rejects.toThrow('Cannot find native module');
        await expect(execution.request(OPTIONS)).rejects.not.toBeInstanceOf(ExecutionRequestException);
        expect(() => execution.assertAvailable()).toThrow('Cannot find native module');
    });

    it('assertAvailable resolves the native module once and caches it', async () => {
        const { native } = makeNative();
        (requireNativeModule as jest.Mock).mockReturnValue(native);
        const execution = new BackgroundExecution();

        execution.assertAvailable();
        execution.assertAvailable();
        await execution.request(OPTIONS);

        expect(requireNativeModule).toHaveBeenCalledTimes(1);
        expect(requireNativeModule).toHaveBeenCalledWith('BackgroundExecution');
    });
});
