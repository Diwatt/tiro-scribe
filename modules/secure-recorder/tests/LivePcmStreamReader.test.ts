/**
 * Tests for LivePcmStreamReader.
 *
 * O - One: open binds the stream to the native-issued stream id
 * M - Many: samples advance the expected sample counter, gaps re-anchor on it
 * B - Boundary: a lot captured before opening emits the pre-opening gap first
 * I - Interface: close delegates with the bound id, the id never leaks
 * E - Exceptions: native failures are normalized and surfaced
 */

import { ErrorCode } from '../src/ErrorCode';
import { LivePcmStreamReader } from '../src/LivePcmStreamReader';
import type { LivePcmChunk } from '../src/Type/LivePcmChunk';
import type { NativeRecorderModule } from '../src/Type';

type FakeNativeModule = {
    startLivePcmStream: jest.Mock;
    readLivePcmChunk: jest.Mock;
    stopLivePcmStream: jest.Mock;
};

function makeFakeNativeModule(): FakeNativeModule & NativeRecorderModule {
    return {
        startLivePcmStream: jest.fn(),
        readLivePcmChunk: jest.fn(),
        stopLivePcmStream: jest.fn(),
    } as unknown as FakeNativeModule & NativeRecorderModule;
}

describe('LivePcmStreamReader', () => {
    let nativeModule: FakeNativeModule & NativeRecorderModule;

    beforeEach(() => {
        nativeModule = makeFakeNativeModule();
        nativeModule.startLivePcmStream.mockResolvedValue('stream-42');
    });

    it('open should bind the stream to the id issued by the native module', async () => {
        const reader = await LivePcmStreamReader.open(nativeModule);

        expect(nativeModule.startLivePcmStream).toHaveBeenCalledTimes(1);

        const chunk: LivePcmChunk = { kind: 'samples', startSample: 0, data: new Uint8Array(8) };
        nativeModule.readLivePcmChunk.mockResolvedValueOnce(chunk);

        await expect(reader.readNext()).resolves.toEqual(chunk);
        expect(nativeModule.readLivePcmChunk).toHaveBeenCalledWith('stream-42');
    });

    it('should emit the pre-opening gap when the first lot starts beyond sample zero', async () => {
        const reader = await LivePcmStreamReader.open(nativeModule);
        nativeModule.readLivePcmChunk.mockResolvedValueOnce({ kind: 'samples', startSample: 1600, data: new Uint8Array(32) });

        const gap = await reader.readNext();

        expect(gap).toEqual({ kind: 'gap', startSample: 0, nbSamples: 1600 });

        const lot = await reader.readNext();

        expect(lot.kind).toBe('samples');
        expect(lot.startSample).toBe(1600);
    });

    it('should re-anchor a native gap on the expected sample so the position never drifts', async () => {
        const reader = await LivePcmStreamReader.open(nativeModule);
        nativeModule.readLivePcmChunk.mockResolvedValueOnce({ kind: 'samples', startSample: 0, data: new Uint8Array(100) });
        await reader.readNext();

        nativeModule.readLivePcmChunk.mockResolvedValueOnce({ kind: 'gap', startSample: 999, nbSamples: 50 });
        const gap = await reader.readNext();

        expect(gap).toEqual({ kind: 'gap', startSample: 50, nbSamples: 50 });
    });

    it('should idle and end untouched when no sample position is involved', async () => {
        const reader = await LivePcmStreamReader.open(nativeModule);
        nativeModule.readLivePcmChunk.mockResolvedValueOnce({ kind: 'idle' });

        await expect(reader.readNext()).resolves.toEqual({ kind: 'idle' });

        nativeModule.readLivePcmChunk.mockResolvedValueOnce({ kind: 'ended' });

        await expect(reader.readNext()).resolves.toEqual({ kind: 'ended' });
    });

    it('close should delegate with the bound stream id', async () => {
        const reader = await LivePcmStreamReader.open(nativeModule);

        await reader.close();

        expect(nativeModule.stopLivePcmStream).toHaveBeenCalledWith('stream-42');
    });

    it('should normalize native failures into SecureRecorderError', async () => {
        const reader = await LivePcmStreamReader.open(nativeModule);
        nativeModule.readLivePcmChunk.mockRejectedValueOnce(new Error('unknown live pcm stream'));

        await expect(reader.readNext()).rejects.toMatchObject({
            code: ErrorCode.RecordingFailed,
            message: 'unknown live pcm stream',
        });
    });
});
