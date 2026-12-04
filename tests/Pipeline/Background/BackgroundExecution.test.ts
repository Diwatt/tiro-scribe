import { Container } from '@/Core/Container';
import '@/Pipeline/Background/BackgroundLeaseCoordinator';
import type { NativeBackgroundExecution, ReleasedEventPayload } from 'background-execution';
import { BackgroundExecution, ExecutionRequestException } from 'background-execution';
import { requireNativeModule } from 'expo-modules-core';

jest.mock('expo-modules-core', () => ({
    requireNativeModule: jest.fn(),
}));

describe('BackgroundExecution', () => {
    it('is registered in the container by its consumer, the keep-alive', () => {
        expect(Container.get(BackgroundExecution)).toBeInstanceOf(BackgroundExecution);
    });

    it('surfaces the missing native module at startup instead of at the first request', () => {
        (requireNativeModule as jest.Mock).mockImplementation(() => {
            throw new Error('Native module BackgroundExecution is missing.');
        });

        expect(() => Container.get(BackgroundExecution).assertAvailable()).toThrow();
    });

    describe('request', () => {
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

        it('a request while a grant is active returns the existing grant', async () => {
            const { native } = makeNative();
            (requireNativeModule as jest.Mock).mockReturnValue(native);
            const execution = new BackgroundExecution();

            const first = await execution.request({ title: '2 séances en attente', totalUnits: 6 });
            const second = await execution.request({ title: '2 séances en attente', totalUnits: 6 });

            expect(second).toBe(first);
            expect(native.request).toHaveBeenCalledTimes(1);
        });

        it('a refusal hands the native grant back and the next request starts clean', async () => {
            const { native } = makeNative();
            (requireNativeModule as jest.Mock).mockReturnValue(native);
            const execution = new BackgroundExecution();
            native.request = jest.fn()
                .mockRejectedValueOnce(new Error('The system refused the foreground service start'))
                .mockResolvedValueOnce(undefined);

            await expect(execution.request({ title: 't', totalUnits: 1 })).rejects.toThrow(ExecutionRequestException);
            expect(native.release).toHaveBeenCalledTimes(1);

            const second = await execution.request({ title: 't', totalUnits: 1 });
            expect(second.isReleased).toBe(false);
        });

        it('the typed reason rides the rejection: the timeout, the service failure, the refusal', async () => {
            const { native } = makeNative();
            (requireNativeModule as jest.Mock).mockReturnValue(native);
            const execution = new BackgroundExecution();

            const reasonFor = async (code: string): Promise<ExecutionRequestException> => {
                native.request = jest.fn().mockRejectedValue({ code, message: 'rejected' });
                const error: unknown = await execution.request({ title: 't', totalUnits: 1 }).catch((caught: unknown) => caught);

                return error as ExecutionRequestException;
            };

            expect((await reasonFor('REQUEST_TIMEOUT')).reason).toBe('timeout');
            expect((await reasonFor('SERVICE_FAILED')).reason).toBe('serviceFailed');
            expect((await reasonFor('START_FAILED')).reason).toBe('refused');
        });
    });
});
