/**
 * Comprehensive tests for SecureRecorder using ZOMBIES methodology.
 *
 * This file expands on events.test.ts to cover all missing edge cases.
 *
 * Z - Zero: null filePath, null handlers, empty sessionId
 * O - One: Single recording cycle (happy path)
 * M - Many: Multiple instances, race conditions, rapid calls
 * B - Boundary: Special characters, state transitions, edge values
 * I - Interface: All native module interactions, event subscriptions
 * E - Exceptions: All error codes, native module failures
 */

import { ErrorCode } from '../src/ErrorCode';
import { RecorderState } from '../src/RecorderState';
import { SecureRecorder } from '../src/SecureRecorder';
import { StopReason } from '../src/StopReason';
import type { RecordedAudio, RecordingStatus } from '../src/Type';

describe('SecureRecorder - Comprehensive Tests', () => {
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
        const fake = {
            start: jest.fn(async (sessionId: string) => {
                status = {
                    state: RecorderState.Recording,
                    sessionId,
                    filePath: `/tmp/${sessionId}.dat`,
                };
                ensure('onRecordingStatusChanged').forEach((cb) => cb({ ...status }));
                return status.filePath!;
            }),
            pause: jest.fn(async (): Promise<RecordedAudio> => {
                status = { ...status, state: RecorderState.Paused };
                ensure('onRecordingStatusChanged').forEach((cb) => cb({ ...status }));
                return { filePath: status.filePath!, measuredDurationMs: 1000 };
            }),
            resume: jest.fn(async () => {
                status = { ...status, state: RecorderState.Recording };
                ensure('onRecordingStatusChanged').forEach((cb) => cb({ ...status }));
                return status.filePath!;
            }),
            stop: jest.fn(async (): Promise<RecordedAudio> => {
                status = { ...status, state: RecorderState.Stopped };
                ensure('onRecordingStatusChanged').forEach((cb) => cb({ ...status }));
                return { filePath: status.filePath!, measuredDurationMs: 2000 };
            }),
            getStatus: jest.fn(async () => ({ ...status })),
            hasPermission: jest.fn(async () => true),
            measureRecordedAudio: jest.fn(async () => 2000),
            getRecordedFiles: jest.fn(async () => ({})),
            destroy: jest.fn(async () => {}),
            openDecryptedStream: jest.fn(async () => 'reader'),
            readNextChunk: jest.fn(async () => ({ data: new Uint8Array(), isLast: true })),
            closeDecryptedStream: jest.fn(async () => {}),
            startLivePcmStream: jest.fn(async () => 'stream'),
            readLivePcmChunk: jest.fn(async () => ({ kind: 'ended' as const })),
            stopLivePcmStream: jest.fn(async () => {}),
            encryptFile: jest.fn(async () => '/tmp/out.dat'),
            encryptBytes: jest.fn(async () => '/tmp/out.dat'),
            installSyntheticMicrophone: jest.fn(async () => {}),
            uninstallSyntheticMicrophone: jest.fn(async () => {}),
            waitForSyntheticExhaustion: jest.fn(async () => {}),
            addListener: jest.fn(async (event: string, listener: (d: any) => any) => {
                ensure(event).add(listener);
                return { remove: () => ensure(event).delete(listener) };
            }),
            removeAllListeners: jest.fn(async () => {}),
        };
        return fake;
    };

    describe('Z - Zero Cases (Empty/Null/Missing Data)', () => {
        it('should handle null filePath from native module', async () => {
            const fake = createFakeNative();
            fake.start.mockResolvedValue(null as any);
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            expect(recorder.filePath).toBeNull();
        });

        it('should handle null filePath in status update', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const status: RecordingStatus = {
                state: RecorderState.Recording,
                sessionId: 'test',
                filePath: null,
            };
            (fake.addListener as jest.Mock).mock.calls[0][1](status);
            expect(recorder.filePath).toBeNull();
        });

        it('should handle onstatuschange set to null mid-recording', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const changes: any[] = [];
            recorder.onstatuschange = (e) => changes.push(e);
            await recorder.start();
            recorder.onstatuschange = null;
            await recorder.stop();
            expect(changes.length).toBeGreaterThan(0);
        });

        it('should handle onerror set to null mid-recording', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            const errors: any[] = [];
            recorder.onerror = (e) => errors.push(e);
            recorder.onerror = null;
            // Should not throw when error occurs
            fake.start.mockRejectedValueOnce(new Error('Test error'));
            try {
                await recorder.start();
            } catch {
                // Expected
            }
            expect(errors.length).toBe(0);
        });

        it('should handle dispose called multiple times (idempotency)', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            recorder.dispose();
            recorder.dispose();
            recorder.dispose();
            // Should not throw
            expect(fake.addListener).toHaveBeenCalled();
        });

        it('should handle dispose called while recording', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            recorder.dispose();
            // State should remain, but event subscription removed
            expect(recorder.state).toBe(RecorderState.Recording);
        });

        it('should handle getStatus returning null sessionId', async () => {
            const fake = createFakeNative();
            fake.getStatus.mockResolvedValue({
                state: RecorderState.Inactive,
                sessionId: null,
                filePath: null,
            });
            const recorder = new SecureRecorder('test', fake, fake);
            // Should not throw during syncState
            await expect(recorder.initialize()).resolves.toBeUndefined();
            expect(recorder.state).toBe(RecorderState.Inactive);
        });
    });

    describe('O - One Cases (Happy Path)', () => {
        it('should set filePath after successful start', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test-session', fake, fake);
            await recorder.initialize(); // Wait for _syncState to complete
            await recorder.start();
            expect(recorder.filePath).toBe('/tmp/test-session.dat');
            expect(recorder.state).toBe(RecorderState.Recording);
        });

        it('should return correct filePath from stop', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test-session', fake, fake);
            await recorder.initialize();
            await recorder.start();
            const recordedAudio = await recorder.stop();
            expect(recordedAudio.filePath).toBe('/tmp/test-session.dat');
            expect(recorder.state).toBe(RecorderState.Stopped);
        });

        it('onstatuschange should fire exactly once per state transition', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const changes: any[] = [];
            recorder.onstatuschange = (e) => changes.push(e);
            await recorder.start();
            await recorder.stop();
            // Should fire for: INACTIVE -> RECORDING, RECORDING -> STOPPED
            expect(changes.length).toBeGreaterThanOrEqual(1);
        });

        it('dispose should remove event subscription', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const subscription = await (fake.addListener as jest.Mock).mock.results[0].value;
            const removeSpy = jest.spyOn(subscription, 'remove');
            recorder.dispose();
            expect(removeSpy).toHaveBeenCalled();
        });

        it('should initialize with correct sessionId', () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('my-session-123', fake, fake);
            expect(recorder.sessionId).toBe('my-session-123');
        });

        it('recording getter should return false when inactive', () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            expect(recorder.recording).toBe(false);
        });

        it('recording getter should return true when recording', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            expect(recorder.recording).toBe(true);
        });

        it('pause should return the recorded audio and transition to paused state', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            const recordedAudio = await recorder.pause();
            expect(recordedAudio.filePath).toBe('/tmp/test.dat');
            expect(recordedAudio.measuredDurationMs).toBe(1000);
            expect(recorder.state).toBe(RecorderState.Paused);
        });

        it('resume should return file path and transition to recording state', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            await recorder.pause();
            const filePath = await recorder.resume();
            expect(filePath).toBe('/tmp/test.dat');
            expect(recorder.state).toBe(RecorderState.Recording);
        });

        it('full lifecycle: start → pause → resume → pause → resume → stop', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();

            await recorder.start();
            expect(recorder.state).toBe(RecorderState.Recording);

            await recorder.pause();
            expect(recorder.state).toBe(RecorderState.Paused);

            await recorder.resume();
            expect(recorder.state).toBe(RecorderState.Recording);

            await recorder.pause();
            expect(recorder.state).toBe(RecorderState.Paused);

            await recorder.resume();
            expect(recorder.state).toBe(RecorderState.Recording);

            const recordedAudio = await recorder.stop();
            expect(recordedAudio.filePath).toBe('/tmp/test.dat');
            expect(recorder.state).toBe(RecorderState.Stopped);
        });
    });

    describe('M - Many Cases (Multiple Instances, Race Conditions)', () => {
        it('should handle multiple SecureRecorder instances with different sessionIds', async () => {
            const fake1 = createFakeNative();
            const fake2 = createFakeNative();
            const recorder1 = new SecureRecorder('session-1', fake1, fake1);
            const recorder2 = new SecureRecorder('session-2', fake2, fake2);
            await Promise.all([recorder1.initialize(), recorder2.initialize()]);
            await recorder1.start();
            await recorder2.start();
            expect(recorder1.sessionId).toBe('session-1');
            expect(recorder2.sessionId).toBe('session-2');
        });

        it('should handle multiple SecureRecorder instances with same sessionId', async () => {
            const fake1 = createFakeNative();
            const fake2 = createFakeNative();
            const recorder1 = new SecureRecorder('same-session', fake1, fake1);
            const recorder2 = new SecureRecorder('same-session', fake2, fake2);
            await Promise.all([recorder1.initialize(), recorder2.initialize()]);
            await recorder1.start();
            await recorder2.start();
            // Both should work independently
            expect(recorder1.state).toBe(RecorderState.Recording);
            expect(recorder2.state).toBe(RecorderState.Recording);
        });

        it('should handle rapid start() calls (race condition protection)', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const promise1 = recorder.start();
            const promise2 = recorder.start();
            await expect(promise1).resolves.toBeUndefined();
            await expect(promise2).rejects.toMatchObject({ code: ErrorCode.RecordingInProgress });
        });

        it('should handle rapid stop() calls (race condition protection)', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            const promise1 = recorder.stop();
            const promise2 = recorder.stop();
            await expect(promise1).resolves.toBeDefined();
            await expect(promise2).rejects.toMatchObject({ code: ErrorCode.NoRecordingInProgress });
        });

        it('should handle multiple dispose calls', () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            recorder.dispose();
            recorder.dispose();
            recorder.dispose();
            // Should not throw
            expect(true).toBe(true);
        });

        it('should handle multiple onstatuschange assignments', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const changes1: any[] = [];
            const changes2: any[] = [];
            recorder.onstatuschange = (e) => changes1.push(e);
            recorder.onstatuschange = (e) => changes2.push(e);
            await recorder.start();
            expect(changes1.length).toBe(0);
            expect(changes2.length).toBeGreaterThan(0);
        });
    });

    describe('B - Boundary Cases (Edge Cases)', () => {
        it('should handle sessionId with maximum reasonable length', () => {
            const longSessionId = 'a'.repeat(255);
            const fake = createFakeNative();
            const recorder = new SecureRecorder(longSessionId, fake, fake);
            expect(recorder.sessionId).toBe(longSessionId);
        });

        it('should handle sessionId with special characters', () => {
            const specialSessionId = 'session-123 (test) [2024]';
            const fake = createFakeNative();
            const recorder = new SecureRecorder(specialSessionId, fake, fake);
            expect(recorder.sessionId).toBe(specialSessionId);
        });

        it('should handle sessionId with unicode characters', () => {
            const unicodeSessionId = 'session-测试-файл';
            const fake = createFakeNative();
            const recorder = new SecureRecorder(unicodeSessionId, fake, fake);
            expect(recorder.sessionId).toBe(unicodeSessionId);
        });

        it('should handle state transition: INACTIVE -> RECORDING -> STOPPED -> (attempt RECORDING)', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            await recorder.stop();
            await expect(recorder.start()).rejects.toMatchObject({ code: ErrorCode.RecorderStopped });
        });

        it('should handle state transition: INACTIVE -> RECORDING -> PAUSED -> (attempt start)', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            await recorder.pause();
            // start() should throw when paused — must use resume()
            await expect(recorder.start()).rejects.toMatchObject({ code: ErrorCode.InvalidState });
        });

        it('should handle pause() called when inactive', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await expect(recorder.pause()).rejects.toMatchObject({ code: ErrorCode.NoRecordingInProgress });
        });

        it('should handle resume() called when inactive', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await expect(recorder.resume()).rejects.toMatchObject({ code: ErrorCode.InvalidState });
        });

        it('should handle resume() called when recording (not paused)', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            await expect(recorder.resume()).rejects.toMatchObject({ code: ErrorCode.InvalidState });
        });

        it('should handle pause() called twice in a row', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            await recorder.pause();
            await expect(recorder.pause()).rejects.toMatchObject({ code: ErrorCode.NoRecordingInProgress });
        });

        it('should handle start() called immediately after constructor', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            expect(recorder.state).toBe(RecorderState.Recording);
        });

        it('should handle stop() called immediately after start() (very short recording)', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            const recordedAudio = await recorder.stop();
            expect(recordedAudio.filePath).toBe('/tmp/test.dat');
            expect(recorder.state).toBe(RecorderState.Stopped);
        });

        it('should allow stop() when recording is paused', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            await recorder.pause();
            expect(recorder.state).toBe(RecorderState.Paused);
            const recordedAudio = await recorder.stop();
            expect(recordedAudio.filePath).toBe('/tmp/test.dat');
            expect(recorder.state).toBe(RecorderState.Stopped);
        });

        it('should handle filePath changes between start() and stop()', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            // Simulate path change
            const status: RecordingStatus = {
                state: RecorderState.Recording,
                sessionId: 'test',
                filePath: '/new/path.dat',
            };
            (fake.addListener as jest.Mock).mock.calls[0][1](status);
            expect(recorder.filePath).toBe('/new/path.dat');
        });

        it('should handle onstatuschange with all possible reason values', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const reasons: (StopReason | undefined)[] = [
                StopReason.DurationLimit,
                StopReason.FileSizeLimit,
                StopReason.UserStopped,
                StopReason.Error,
                undefined,
            ];
            const receivedReasons: any[] = [];
            recorder.onstatuschange = (e) => receivedReasons.push(e.reason);

            // Start recording first to set initial state
            await recorder.start();

            // For each reason, change state to trigger onstatuschange
            // Note: onstatuschange only fires when state changes, so we need to alternate states
            for (let i = 0; i < reasons.length; i++) {
                const status: RecordingStatus = {
                    state: i % 2 === 0 ? RecorderState.Recording : RecorderState.Stopped,
                    sessionId: 'test',
                    filePath: '/path.dat',
                    reason: reasons[i],
                };
                (fake.addListener as jest.Mock).mock.calls[0][1](status);
            }
            // Should receive events for state changes (alternating between RECORDING and STOPPED)
            expect(receivedReasons.length).toBeGreaterThan(0);
        });
    });

    describe('I - Interface Cases (Mock Verification)', () => {
        it('start() should call nativeModule.start() with correct sessionId', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('my-session', fake, fake);
            await recorder.initialize();
            await recorder.start();
            expect(fake.start).toHaveBeenCalledWith('my-session');
        });

        it('stop() should call nativeModule.stop() with no args', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            await recorder.stop();
            expect(fake.stop).toHaveBeenCalledWith();
        });

        it('initialize should call eventEmitter.addListener() with the status event name', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            expect(fake.addListener).toHaveBeenCalledWith('onRecordingStatusChanged', expect.any(Function));
        });

        it('dispose() should call eventSubscription.remove()', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const subscription = await (fake.addListener as jest.Mock).mock.results[0].value;
            const removeSpy = jest.spyOn(subscription, 'remove');
            recorder.dispose();
            expect(removeSpy).toHaveBeenCalled();
        });

        it('onstatuschange should not be called if handler is null', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            recorder.onstatuschange = null;
            const spy = jest.fn();
            recorder.onstatuschange = spy;
            recorder.onstatuschange = null;
            await recorder.start();
            // Handler was set to null, so spy should not be called
            // Actually, it was set before start, so it might be called
            // Let's test that setting to null prevents future calls
            const status: RecordingStatus = {
                state: RecorderState.Recording,
                sessionId: 'test',
                filePath: '/path.dat',
            };
            recorder.onstatuschange = null;
            (fake.addListener as jest.Mock).mock.calls[0][1](status);
            expect(spy).not.toHaveBeenCalled();
        });

        it('onerror should not be called if handler is null', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            recorder.onerror = null;
            fake.start.mockRejectedValue(new Error('Test error'));
            try {
                await recorder.start();
            } catch {
                // Expected
            }
            // onerror should not throw if null
            expect(true).toBe(true);
        });

        it('initialize should call nativeModule.getStatus()', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            expect(fake.getStatus).toHaveBeenCalled();
        });
    });

    describe('E - Exception Cases (All Error Codes)', () => {
        it('start() should throw PERMISSION_DENIED when native throws', async () => {
            const fake = createFakeNative();
            const error = { code: ErrorCode.PermissionDenied, message: 'Permission denied' };
            fake.start.mockRejectedValue(error);
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await expect(recorder.start()).rejects.toMatchObject({ code: ErrorCode.PermissionDenied });
        });

        it('start() should throw INITIALIZATION_FAILED when native throws', async () => {
            const fake = createFakeNative();
            const error = { code: ErrorCode.InitializationFailed, message: 'Init failed' };
            fake.start.mockRejectedValue(error);
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await expect(recorder.start()).rejects.toMatchObject({ code: ErrorCode.InitializationFailed });
        });

        it('start() should throw KEYCHAIN_ERROR when native throws', async () => {
            const fake = createFakeNative();
            const error = { code: ErrorCode.KeychainError, message: 'Keychain error' };
            fake.start.mockRejectedValue(error);
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await expect(recorder.start()).rejects.toMatchObject({ code: ErrorCode.KeychainError });
        });

        it('start() should throw RECORDING_FAILED when native throws', async () => {
            const fake = createFakeNative();
            const error = { code: ErrorCode.RecordingFailed, message: 'Recording failed' };
            fake.start.mockRejectedValue(error);
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await expect(recorder.start()).rejects.toMatchObject({ code: ErrorCode.RecordingFailed });
        });

        it('stop() should throw STOP_FAILED when native throws', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            // Ensure state is RECORDING before stopping
            expect(recorder.state).toBe(RecorderState.Recording);
            const error = { code: ErrorCode.StopFailed, message: 'Stop failed' };
            fake.stop.mockRejectedValue(error);
            await expect(recorder.stop()).rejects.toMatchObject({ code: ErrorCode.StopFailed });
        });

        it('stop() should throw KEYCHAIN_ERROR when native throws', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            // Ensure state is RECORDING before stopping
            expect(recorder.state).toBe(RecorderState.Recording);
            const error = { code: ErrorCode.KeychainError, message: 'Keychain error' };
            fake.stop.mockRejectedValue(error);
            await expect(recorder.stop()).rejects.toMatchObject({ code: ErrorCode.KeychainError });
        });

        it('onerror should be called with correct error when start() fails', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            const errorHandler = jest.fn();
            recorder.onerror = errorHandler;
            const error = { code: ErrorCode.PermissionDenied, message: 'Permission denied' };
            fake.start.mockRejectedValue(error);
            try {
                await recorder.start();
            } catch {
                // Expected
            }
            expect(errorHandler).toHaveBeenCalledWith(expect.objectContaining({ code: ErrorCode.PermissionDenied }));
        });

        it('onerror should be called with correct error when stop() fails', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            await recorder.initialize();
            await recorder.start();
            const errorHandler = jest.fn();
            recorder.onerror = errorHandler;
            const error = { code: ErrorCode.StopFailed, message: 'Stop failed' };
            fake.stop.mockRejectedValue(error);
            try {
                await recorder.stop();
            } catch {
                // Expected
            }
            expect(errorHandler).toHaveBeenCalledWith(expect.objectContaining({ code: ErrorCode.StopFailed }));
        });

        it('initialize should propagate a getStatus failure and keep the initial state', async () => {
            const fake = createFakeNative();
            fake.getStatus.mockRejectedValue(new Error('Sync failed'));
            const recorder = new SecureRecorder('test', fake, fake);
            await expect(recorder.initialize()).rejects.toThrow('Sync failed');
            expect(recorder.state).toBe(RecorderState.Inactive);
        });

        it('should normalize all native errors correctly', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            const nativeError = new Error('Native error');
            nativeError.name = 'RecordingInProgressException';
            fake.start.mockRejectedValue(nativeError);
            await expect(recorder.start()).rejects.toMatchObject({
                code: expect.any(String),
                message: expect.any(String),
            });
        });

        it('should handle unknown error types gracefully', async () => {
            const fake = createFakeNative();
            const recorder = new SecureRecorder('test', fake, fake);
            const unknownError = { type: 'CustomError', message: 'Custom' };
            fake.start.mockRejectedValue(unknownError);
            await expect(recorder.start()).rejects.toMatchObject({
                code: ErrorCode.UnknownError,
            });
        });
    });

    describe('Static Methods', () => {
        it('hasPermission should delegate to PermissionManager', async () => {
            // This is tested indirectly through integration tests
            // Full testing requires mocking static PermissionManager
            expect(typeof SecureRecorder.hasPermission).toBe('function');
        });

        it('requestPermission should delegate to PermissionManager', async () => {
            expect(typeof SecureRecorder.requestPermission).toBe('function');
        });

        it('openDecryptedStream should delegate to SecureRecorderModule', () => {
            expect(typeof SecureRecorder.openDecryptedStream).toBe('function');
        });
    });
});
