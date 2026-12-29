/**
 * Tests for SecureRecorderModule using ZOMBIES methodology.
 *
 * Z - Zero: Native module unavailable, null/undefined responses
 * O - One: Single method call (happy path)
 * M - Many: Multiple method calls, concurrent operations, lazy module cache
 * B - Boundary: All methods, different parameter types
 * I - Interface: Verify all methods delegate to native module correctly
 * E - Exceptions: Module loading failures, native method failures
 */

import { jest } from '@jest/globals';
import { RecorderState } from '../src/RecorderState';
import type { RecordingStatus } from '../src/Type';

const mockRequireNativeModule = jest.fn();

jest.unstable_mockModule('expo-modules-core', () => ({
    requireNativeModule: mockRequireNativeModule,
}));

type AsyncMock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;

const createAsyncMock = (): AsyncMock => jest.fn<(...args: unknown[]) => Promise<unknown>>();

const createNativeMock = () => ({
    start: createAsyncMock(),
    pause: createAsyncMock(),
    resume: createAsyncMock(),
    stop: createAsyncMock(),
    getStatus: createAsyncMock(),
    hasPermission: createAsyncMock(),
    measureRecordedAudio: createAsyncMock(),
    getRecordedFiles: createAsyncMock(),
    destroy: createAsyncMock(),
    openDecryptedStream: createAsyncMock(),
    readNextChunk: createAsyncMock(),
    closeDecryptedStream: createAsyncMock(),
    startLivePcmStream: createAsyncMock(),
    readLivePcmChunk: createAsyncMock(),
    stopLivePcmStream: createAsyncMock(),
    encryptFile: createAsyncMock(),
    encryptBytes: createAsyncMock(),
    installSyntheticMicrophone: createAsyncMock(),
    uninstallSyntheticMicrophone: createAsyncMock(),
    waitForSyntheticExhaustion: createAsyncMock(),
    addListener: createAsyncMock(),
    removeAllListeners: createAsyncMock(),
});

type NativeMock = ReturnType<typeof createNativeMock>;

describe('SecureRecorderModule', () => {
    let mockNativeModule: NativeMock;
    let SecureRecorderModule: typeof import('../src/SecureRecorderModule').SecureRecorderModule;

    beforeEach(async () => {
        jest.resetModules();
        mockRequireNativeModule.mockReset();
        mockNativeModule = createNativeMock();
        mockRequireNativeModule.mockReturnValue(mockNativeModule);
        ({ SecureRecorderModule } = await import('../src/SecureRecorderModule'));
    });

    describe('Z - Zero Cases (Empty/Null/Missing Data)', () => {
        it('should reject when requireNativeModule returns null', async () => {
            mockRequireNativeModule.mockReturnValue(null);
            await expect(SecureRecorderModule.start('test')).rejects.toThrow(/initialization failed/);
        });

        it('should reject when requireNativeModule returns undefined', async () => {
            mockRequireNativeModule.mockReturnValue(undefined);
            await expect(SecureRecorderModule.start('test')).rejects.toThrow(/initialization failed/);
        });

        it('should surface a helpful message when requireNativeModule throws', async () => {
            mockRequireNativeModule.mockImplementation(() => {
                throw new Error("Cannot find native module 'SecureRecorder'");
            });
            await expect(SecureRecorderModule.start('test')).rejects.toThrow(/development build|Expo Go/);
        });

        it('should include the original error when requireNativeModule throws', async () => {
            mockRequireNativeModule.mockImplementation(() => {
                throw new Error('Module not found');
            });
            await expect(SecureRecorderModule.start('test')).rejects.toThrow(/Module not found/);
        });

        it('should forward null sessionId unchanged to the native module', async () => {
            mockNativeModule.start.mockResolvedValue('/path.dat');
            await expect(SecureRecorderModule.start(null as unknown as string)).resolves.toBe('/path.dat');
            expect(mockNativeModule.start).toHaveBeenCalledWith(null);
        });

        it('should forward an empty sessionId unchanged to the native module', async () => {
            mockNativeModule.start.mockResolvedValue('/path.dat');
            await expect(SecureRecorderModule.start('')).resolves.toBe('/path.dat');
            expect(mockNativeModule.start).toHaveBeenCalledWith('');
        });
    });

    describe('O - One Cases (Happy Path)', () => {
        it('start should delegate to native module', async () => {
            mockNativeModule.start.mockResolvedValue('/tmp/test-session.dat');
            const result = await SecureRecorderModule.start('test-session');
            expect(result).toBe('/tmp/test-session.dat');
            expect(mockNativeModule.start).toHaveBeenCalledWith('test-session');
        });

        it('pause should delegate to native module', async () => {
            const recordedAudio = { filePath: '/tmp/session.dat', measuredDurationMs: 1200 };
            mockNativeModule.pause.mockResolvedValue(recordedAudio);
            await expect(SecureRecorderModule.pause()).resolves.toEqual(recordedAudio);
            expect(mockNativeModule.pause).toHaveBeenCalledWith();
        });

        it('resume should delegate to native module', async () => {
            mockNativeModule.resume.mockResolvedValue('/tmp/session.dat');
            await expect(SecureRecorderModule.resume()).resolves.toBe('/tmp/session.dat');
            expect(mockNativeModule.resume).toHaveBeenCalledWith();
        });

        it('stop should delegate to native module', async () => {
            const recordedAudio = { filePath: '/tmp/session.dat', measuredDurationMs: 2400 };
            mockNativeModule.stop.mockResolvedValue(recordedAudio);
            await expect(SecureRecorderModule.stop()).resolves.toEqual(recordedAudio);
            expect(mockNativeModule.stop).toHaveBeenCalledWith();
        });

        it('getStatus should delegate to native module', async () => {
            const status: RecordingStatus = {
                state: RecorderState.Recording,
                sessionId: 'test-session',
                filePath: '/tmp/test-session.dat',
            };
            mockNativeModule.getStatus.mockResolvedValue(status);
            await expect(SecureRecorderModule.getStatus()).resolves.toEqual(status);
            expect(mockNativeModule.getStatus).toHaveBeenCalledWith();
        });

        it('hasPermission should delegate to native module', async () => {
            mockNativeModule.hasPermission.mockResolvedValue(true);
            await expect(SecureRecorderModule.hasPermission()).resolves.toBe(true);
            expect(mockNativeModule.hasPermission).toHaveBeenCalledWith();
        });

        it('measureRecordedAudio should delegate to native module', async () => {
            mockNativeModule.measureRecordedAudio.mockResolvedValue(3000);
            await expect(SecureRecorderModule.measureRecordedAudio('/tmp/session.dat')).resolves.toBe(3000);
            expect(mockNativeModule.measureRecordedAudio).toHaveBeenCalledWith('/tmp/session.dat');
        });

        it('getRecordedFiles should delegate to native module', async () => {
            const files = { '/tmp/session.dat': 4096 };
            mockNativeModule.getRecordedFiles.mockResolvedValue(files);
            await expect(SecureRecorderModule.getRecordedFiles('session-')).resolves.toEqual(files);
            expect(mockNativeModule.getRecordedFiles).toHaveBeenCalledWith('session-');
        });

        it('destroy should delegate to native module', async () => {
            mockNativeModule.destroy.mockResolvedValue(undefined);
            await expect(SecureRecorderModule.destroy('/tmp/session.dat')).resolves.toBeUndefined();
            expect(mockNativeModule.destroy).toHaveBeenCalledWith('/tmp/session.dat');
        });

        it('encryptFile should default offsetBytes to zero', async () => {
            mockNativeModule.encryptFile.mockResolvedValue('/tmp/out.dat');
            await expect(SecureRecorderModule.encryptFile('/tmp/in.wav', '/tmp/out.dat')).resolves.toBe('/tmp/out.dat');
            expect(mockNativeModule.encryptFile).toHaveBeenCalledWith('/tmp/in.wav', '/tmp/out.dat', 0);
        });

        it('encryptBytes should delegate to native module', async () => {
            const data = new Uint8Array([1, 2, 3]);
            mockNativeModule.encryptBytes.mockResolvedValue('/tmp/out.dat');
            await expect(SecureRecorderModule.encryptBytes(data, '/tmp/out.dat')).resolves.toBe('/tmp/out.dat');
            expect(mockNativeModule.encryptBytes).toHaveBeenCalledWith(data, '/tmp/out.dat');
        });

        it('startLivePcmStream should delegate to native module', async () => {
            mockNativeModule.startLivePcmStream.mockResolvedValue('stream-1');
            await expect(SecureRecorderModule.startLivePcmStream()).resolves.toBe('stream-1');
            expect(mockNativeModule.startLivePcmStream).toHaveBeenCalledWith();
        });

        it('readLivePcmChunk should delegate to native module', async () => {
            const chunk = { kind: 'ended' as const };
            mockNativeModule.readLivePcmChunk.mockResolvedValue(chunk);
            await expect(SecureRecorderModule.readLivePcmChunk('stream-1')).resolves.toEqual(chunk);
            expect(mockNativeModule.readLivePcmChunk).toHaveBeenCalledWith('stream-1');
        });

        it('stopLivePcmStream should delegate to native module', async () => {
            mockNativeModule.stopLivePcmStream.mockResolvedValue(undefined);
            await expect(SecureRecorderModule.stopLivePcmStream('stream-1')).resolves.toBeUndefined();
            expect(mockNativeModule.stopLivePcmStream).toHaveBeenCalledWith('stream-1');
        });

        it('openDecryptedStream should delegate to native module', async () => {
            mockNativeModule.openDecryptedStream.mockResolvedValue('reader-1');
            await expect(SecureRecorderModule.openDecryptedStream('/tmp/session.dat')).resolves.toBe('reader-1');
            expect(mockNativeModule.openDecryptedStream).toHaveBeenCalledWith('/tmp/session.dat');
        });

        it('readNextChunk should delegate to native module', async () => {
            const chunk = { data: new Uint8Array([4, 5]), isLast: true };
            mockNativeModule.readNextChunk.mockResolvedValue(chunk);
            await expect(SecureRecorderModule.readNextChunk('reader-1')).resolves.toEqual(chunk);
            expect(mockNativeModule.readNextChunk).toHaveBeenCalledWith('reader-1');
        });

        it('closeDecryptedStream should delegate to native module', async () => {
            mockNativeModule.closeDecryptedStream.mockResolvedValue(undefined);
            await expect(SecureRecorderModule.closeDecryptedStream('reader-1')).resolves.toBeUndefined();
            expect(mockNativeModule.closeDecryptedStream).toHaveBeenCalledWith('reader-1');
        });

        it('installSyntheticMicrophone should delegate to native module', async () => {
            mockNativeModule.installSyntheticMicrophone.mockResolvedValue(undefined);
            await expect(SecureRecorderModule.installSyntheticMicrophone('/tmp/replay.wav', 2)).resolves.toBeUndefined();
            expect(mockNativeModule.installSyntheticMicrophone).toHaveBeenCalledWith('/tmp/replay.wav', 2);
        });

        it('uninstallSyntheticMicrophone should delegate to native module', async () => {
            mockNativeModule.uninstallSyntheticMicrophone.mockResolvedValue(undefined);
            await expect(SecureRecorderModule.uninstallSyntheticMicrophone()).resolves.toBeUndefined();
            expect(mockNativeModule.uninstallSyntheticMicrophone).toHaveBeenCalledWith();
        });

        it('waitForSyntheticExhaustion should delegate to native module', async () => {
            mockNativeModule.waitForSyntheticExhaustion.mockResolvedValue(undefined);
            await expect(SecureRecorderModule.waitForSyntheticExhaustion()).resolves.toBeUndefined();
            expect(mockNativeModule.waitForSyntheticExhaustion).toHaveBeenCalledWith();
        });

        it('addListener should delegate to native module', async () => {
            const listener = jest.fn();
            const subscription = { remove: jest.fn() };
            mockNativeModule.addListener.mockResolvedValue(subscription);
            await expect(SecureRecorderModule.addListener('onEvent', listener)).resolves.toBe(subscription);
            expect(mockNativeModule.addListener).toHaveBeenCalledWith('onEvent', listener);
        });

        it('removeAllListeners should delegate to native module', async () => {
            mockNativeModule.removeAllListeners.mockResolvedValue(undefined);
            await SecureRecorderModule.removeAllListeners('onEvent');
            expect(mockNativeModule.removeAllListeners).toHaveBeenCalledWith('onEvent');
        });

        it('removeAllListeners should delegate without event name', async () => {
            mockNativeModule.removeAllListeners.mockResolvedValue(undefined);
            await SecureRecorderModule.removeAllListeners();
            expect(mockNativeModule.removeAllListeners).toHaveBeenCalledWith(undefined);
        });
    });

    describe('M - Many Cases (Multiple Calls, Concurrent Operations)', () => {
        it('should cache the native module across calls (lazy loading)', async () => {
            mockNativeModule.start.mockResolvedValueOnce('/path1.dat').mockResolvedValueOnce('/path2.dat');
            const result1 = await SecureRecorderModule.start('session1');
            const result2 = await SecureRecorderModule.start('session2');
            expect(result1).toBe('/path1.dat');
            expect(result2).toBe('/path2.dat');
            expect(mockNativeModule.start).toHaveBeenCalledTimes(2);
            expect(mockRequireNativeModule).toHaveBeenCalledTimes(1);
            expect(mockRequireNativeModule).toHaveBeenCalledWith('SecureRecorder');
        });

        it('should handle concurrent start calls', async () => {
            mockNativeModule.start.mockResolvedValue('/path.dat');
            await Promise.all([SecureRecorderModule.start('session1'), SecureRecorderModule.start('session2')]);
            expect(mockNativeModule.start).toHaveBeenCalledTimes(2);
        });

        it('should handle multiple getStatus calls', async () => {
            const status1: RecordingStatus = { state: RecorderState.Inactive, sessionId: null, filePath: null };
            const status2: RecordingStatus = { state: RecorderState.Recording, sessionId: 'test', filePath: '/path.dat' };
            mockNativeModule.getStatus.mockResolvedValueOnce(status1).mockResolvedValueOnce(status2);
            await expect(SecureRecorderModule.getStatus()).resolves.toEqual(status1);
            await expect(SecureRecorderModule.getStatus()).resolves.toEqual(status2);
        });

        it('should handle multiple addListener calls', async () => {
            const subscription = { remove: jest.fn() };
            mockNativeModule.addListener.mockResolvedValue(subscription);
            await SecureRecorderModule.addListener('event1', jest.fn());
            await SecureRecorderModule.addListener('event2', jest.fn());
            expect(mockNativeModule.addListener).toHaveBeenCalledTimes(2);
        });
    });

    describe('B - Boundary Cases (Edge Cases)', () => {
        it('start should handle a very long sessionId', async () => {
            const longSessionId = 'a'.repeat(1000);
            mockNativeModule.start.mockResolvedValue('/path.dat');
            await SecureRecorderModule.start(longSessionId);
            expect(mockNativeModule.start).toHaveBeenCalledWith(longSessionId);
        });

        it('start should handle sessionId with special characters', async () => {
            const specialSessionId = 'session-123 (test) [2024]';
            mockNativeModule.start.mockResolvedValue('/path.dat');
            await SecureRecorderModule.start(specialSessionId);
            expect(mockNativeModule.start).toHaveBeenCalledWith(specialSessionId);
        });

        it('start should handle sessionId with unicode characters', async () => {
            const unicodeSessionId = 'session-测试-файл';
            mockNativeModule.start.mockResolvedValue('/path.dat');
            await SecureRecorderModule.start(unicodeSessionId);
            expect(mockNativeModule.start).toHaveBeenCalledWith(unicodeSessionId);
        });

        it('getStatus should return every recorder state value', async () => {
            const states = [RecorderState.Inactive, RecorderState.Recording, RecorderState.Paused, RecorderState.Stopped];
            for (const state of states) {
                const status: RecordingStatus = { state, sessionId: 'test', filePath: '/path.dat' };
                mockNativeModule.getStatus.mockResolvedValueOnce(status);
                const result = await SecureRecorderModule.getStatus();
                expect(result.state).toBe(state);
            }
        });

        it('addListener should forward every event name', async () => {
            const subscription = { remove: jest.fn() };
            mockNativeModule.addListener.mockResolvedValue(subscription);
            for (const event of ['onEvent1', 'onEvent2', 'onRecordingStatusChanged']) {
                await SecureRecorderModule.addListener(event, jest.fn());
            }
            expect(mockNativeModule.addListener).toHaveBeenCalledTimes(3);
        });
    });

    describe('I - Interface Cases (Method Delegation Verification)', () => {
        it('all methods should delegate to the native module', async () => {
            mockNativeModule.start.mockResolvedValue('/path.dat');
            mockNativeModule.pause.mockResolvedValue({ filePath: '/path.dat', measuredDurationMs: 1 });
            mockNativeModule.resume.mockResolvedValue('/path.dat');
            mockNativeModule.stop.mockResolvedValue({ filePath: '/path.dat', measuredDurationMs: 2 });
            mockNativeModule.hasPermission.mockResolvedValue(true);
            mockNativeModule.removeAllListeners.mockResolvedValue(undefined);

            await SecureRecorderModule.start('test');
            await SecureRecorderModule.pause();
            await SecureRecorderModule.resume();
            await SecureRecorderModule.stop();
            await SecureRecorderModule.hasPermission();
            await SecureRecorderModule.removeAllListeners('event');

            expect(mockNativeModule.start).toHaveBeenCalled();
            expect(mockNativeModule.pause).toHaveBeenCalled();
            expect(mockNativeModule.resume).toHaveBeenCalled();
            expect(mockNativeModule.stop).toHaveBeenCalled();
            expect(mockNativeModule.hasPermission).toHaveBeenCalled();
            expect(mockNativeModule.removeAllListeners).toHaveBeenCalled();
        });
    });

    describe('E - Exception Cases (Error Handling)', () => {
        it('start should propagate native module errors', async () => {
            mockNativeModule.start.mockRejectedValue(new Error('Native start failed'));
            await expect(SecureRecorderModule.start('test')).rejects.toThrow('Native start failed');
        });

        it('pause should propagate native module errors', async () => {
            mockNativeModule.pause.mockRejectedValue(new Error('Native pause failed'));
            await expect(SecureRecorderModule.pause()).rejects.toThrow('Native pause failed');
        });

        it('resume should propagate native module errors', async () => {
            mockNativeModule.resume.mockRejectedValue(new Error('Native resume failed'));
            await expect(SecureRecorderModule.resume()).rejects.toThrow('Native resume failed');
        });

        it('stop should propagate native module errors', async () => {
            mockNativeModule.stop.mockRejectedValue(new Error('Native stop failed'));
            await expect(SecureRecorderModule.stop()).rejects.toThrow('Native stop failed');
        });

        it('getStatus should propagate native module errors', async () => {
            mockNativeModule.getStatus.mockRejectedValue(new Error('Native getStatus failed'));
            await expect(SecureRecorderModule.getStatus()).rejects.toThrow('Native getStatus failed');
        });

        it('hasPermission should propagate native module errors', async () => {
            mockNativeModule.hasPermission.mockRejectedValue(new Error('Native hasPermission failed'));
            await expect(SecureRecorderModule.hasPermission()).rejects.toThrow('Native hasPermission failed');
        });

        it('addListener should propagate native module errors', async () => {
            mockNativeModule.addListener.mockRejectedValue(new Error('Native addListener failed'));
            await expect(SecureRecorderModule.addListener('event', jest.fn())).rejects.toThrow('Native addListener failed');
        });

        it('removeAllListeners should propagate native module errors', async () => {
            mockNativeModule.removeAllListeners.mockRejectedValue(new Error('Native removeAllListeners failed'));
            await expect(SecureRecorderModule.removeAllListeners('event')).rejects.toThrow(
                'Native removeAllListeners failed',
            );
        });
    });
});
