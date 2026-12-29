/**
 * Tests for SecureRecorder onerror callback (Pure Command pattern).
 * onerror is invoked when start/stop throws; it is not an event subscription.
 */

import { ErrorCode } from '../src/ErrorCode';
import { RecorderState } from '../src/RecorderState';
import type { RecordedAudio, RecordingStatus, StatusChangeEvent } from '../src/Type';

// Bypass root-level Jest mock for this module to test the real class
const { SecureRecorder } = jest.requireActual<typeof import('../src/index')>('../src/index');

// Helpers: minimal native/event emitter fakes for constructor-only tests
const createMinimalNative = () => {
    const listeners = new Map<string, Set<(d: unknown) => unknown>>();
    const ensure = (e: string) => {
        if (!listeners.has(e)) {
            listeners.set(e, new Set());
        }
        return listeners.get(e)!;
    };
    return {
        start: jest.fn(async (_sessionId: string) => '/tmp/mock.dat'),
        stop: jest.fn(async (): Promise<RecordedAudio> => ({ filePath: '/tmp/mock.dat', measuredDurationMs: 0 })),
        getStatus: jest.fn(async (): Promise<RecordingStatus> => ({
            state: RecorderState.Inactive,
            sessionId: null,
            filePath: null,
        })),
        hasPermission: jest.fn(async () => true),
        addListener: jest.fn(async (event: string, listener: (d: unknown) => unknown) => {
            ensure(event).add(listener);
            return { remove: () => ensure(event).delete(listener) };
        }),
        removeAllListeners: jest.fn(async (_e?: string) => {}),
    };
};

const createRejectingStartNative = () => {
    const fake = createMinimalNative();
    fake.start.mockImplementation(async () => {
        const err: any = { code: 'INITIALIZATION_FAILED', message: 'Mock start failed' };
        throw err;
    });
    return fake;
};

describe('SecureRecorder onerror', () => {
    describe('onerror property', () => {
        it('should have onerror property', () => {
            const fake = createMinimalNative();
            const recorder = new SecureRecorder('test-session', fake as any, fake as any);
            expect(recorder.onerror).toBeNull();
        });

        it('should allow setting onerror handler', () => {
            const fake = createMinimalNative();
            const recorder = new SecureRecorder('test-session', fake as any, fake as any);
            const handler = jest.fn();
            recorder.onerror = handler;
            expect(recorder.onerror).toBe(handler);
        });

        it('should allow removing onerror handler', () => {
            const fake = createMinimalNative();
            const recorder = new SecureRecorder('test-session', fake as any, fake as any);
            recorder.onerror = jest.fn();
            recorder.onerror = null;
            expect(recorder.onerror).toBeNull();
        });
    });

    describe('onerror when command throws', () => {
        it('should call onerror when start() throws', async () => {
            const fake = createRejectingStartNative();
            const recorder = new SecureRecorder('test-session', fake as any, fake as any);
            const errorHandler = jest.fn();
            recorder.onerror = errorHandler;

            await expect(recorder.start()).rejects.toMatchObject({ code: 'INITIALIZATION_FAILED' });

            expect(errorHandler).toHaveBeenCalled();
            const errorArg = errorHandler.mock.calls[0][0];
            expect(errorArg).toHaveProperty('code');
            expect(errorArg).toHaveProperty('message');
        });
    });

    describe('state updates and events with fake native module', () => {
        const createFakeNative = () => {
            let status: RecordingStatus = {
                state: RecorderState.Inactive,
                sessionId: null,
                filePath: null,
            };
            const listeners = new Map<string, Set<(d: any) => any>>();
            const ensure = (e: string) => {
                if (!listeners.has(e)) {
                    listeners.set(e, new Set());
                }
                return listeners.get(e)!;
            };
            return {
                start: jest.fn(async (sessionId: string) => {
                    status = { state: RecorderState.Recording, sessionId, filePath: `/tmp/${sessionId}.dat` };
                    ensure('onRecordingStatusChanged').forEach((cb) => cb({ ...status }));
                    return status.filePath!;
                }),
                stop: jest.fn(async (): Promise<RecordedAudio> => {
                    status = { ...status, state: RecorderState.Stopped };
                    ensure('onRecordingStatusChanged').forEach((cb) => cb({ ...status }));
                    return { filePath: status.filePath!, measuredDurationMs: 1000 };
                }),
                getStatus: jest.fn(async () => ({ ...status })),
                hasPermission: jest.fn(async () => true),
                addListener: jest.fn(async (event: string, listener: (d: any) => any) => {
                    ensure(event).add(listener);
                    return { remove: () => ensure(event).delete(listener) };
                }),
                removeAllListeners: jest.fn(async (_e?: string) => {}),
            };
        };

        it('should update state and fire onstatuschange on native status change', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('s-1', fake as any, fake as any);
            await recorder.initialize();

            const changes: StatusChangeEvent[] = [];
            recorder.onstatuschange = (e) => changes.push(e);

            await recorder.start();
            await Promise.resolve();
            expect(recorder.state).toBe(RecorderState.Recording);
            expect(changes[changes.length - 1]?.state).toBe(RecorderState.Recording);

            await recorder.stop();
            await Promise.resolve();
            expect(recorder.state).toBe(RecorderState.Stopped);
            expect(changes[changes.length - 1]?.state).toBe(RecorderState.Stopped);
        });

        it('should throw RecordingInProgress when starting while already recording', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('s-2', fake as any, fake as any);
            await recorder.initialize();

            await recorder.start();
            await Promise.resolve();
            await expect(recorder.start()).rejects.toMatchObject({ code: ErrorCode.RecordingInProgress });
        });

        it('should throw RecorderStopped when starting after stopped', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('s-3', fake as any, fake as any);
            await recorder.initialize();

            await recorder.start();
            await Promise.resolve();
            await recorder.stop();
            await Promise.resolve();

            await expect(recorder.start()).rejects.toMatchObject({ code: ErrorCode.RecorderStopped });
        });

        it('should throw NoRecordingInProgress when stopping while not recording', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('s-4', fake as any, fake as any);

            await expect(recorder.stop()).rejects.toMatchObject({ code: ErrorCode.NoRecordingInProgress });
        });
    });
});

/**
 * Manual test steps (run on device/simulator)
 *
 * const recorder = new SecureRecorder('test-session');
 * recorder.onerror = (error) => console.error('Error:', error);
 *
 * await recorder.start();
 * // recorder.state === 'recording', recorder.filePath set
 *
 * const path = await recorder.stop();
 * // recorder.state === 'stopped', path is the encrypted file path
 */
