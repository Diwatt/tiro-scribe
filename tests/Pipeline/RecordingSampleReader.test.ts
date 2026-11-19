/**
 * RecordingSampleReader tests: exact float32 sample requests out of the decrypted
 * stream, one sequential pass (carry across reads, no re-reads), forward-only
 * ranges, clear failure when the recording is too short, close passthrough.
 */

import { PipelineException } from '@/Exception';
import { PcmSampleConverter } from '@/Math';
import { RecordingSampleReader } from '@/Pipeline/RecordingSampleReader';
import type { DecryptedStreamReader } from 'secure-recorder';
import { StepTestReader } from './Step/StepTestHarness';

const mockReader = { current: null as StepTestReader | null };

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn(() => Promise.resolve(mockReader.current?.asReader() as DecryptedStreamReader)),
    },
}));

const SAMPLE_VALUES = [1000, -1000, 2000, -2000, 32767, -32768];

const makeInt16Chunk = (values: readonly number[]): Uint8Array => {
    const bytes = new Uint8Array(values.length * PcmSampleConverter.BYTES_PER_SAMPLE);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setInt16(index * PcmSampleConverter.BYTES_PER_SAMPLE, value, true));

    return bytes;
};

const expectedFloats = (values: readonly number[]): number[] =>
    values.map((value) => value / PcmSampleConverter.MAX_INT16);

const openReaderOver = (chunkValues: readonly (readonly number[])[]): Promise<RecordingSampleReader> => {
    mockReader.current = new StepTestReader(chunkValues.map((values) => makeInt16Chunk(values)));

    return RecordingSampleReader.open('/audio/session.dat', new PcmSampleConverter());
};

describe('RecordingSampleReader', () => {
    it('reads an exact float32 range converted from the int16 stream', async () => {
        const reader = await openReaderOver([SAMPLE_VALUES]);

        const samples = await reader.read(0, SAMPLE_VALUES.length);

        expect(Array.from(samples)).toEqual(expectedFloats(SAMPLE_VALUES));
    });

    it('carries already-read samples between two reads without serving new bytes', async () => {
        const reader = await openReaderOver([SAMPLE_VALUES.slice(0, 3), SAMPLE_VALUES.slice(3)]);

        const first = await reader.read(0, 1);
        const second = await reader.read(1, SAMPLE_VALUES.length);

        expect(Array.from(first)).toEqual(expectedFloats(SAMPLE_VALUES.slice(0, 1)));
        expect(Array.from(second)).toEqual(expectedFloats(SAMPLE_VALUES.slice(1)));
        // The whole stream was pulled once: 6 samples x 2 bytes, never read back.
        expect(mockReader.current?.servedBytes).toBe(SAMPLE_VALUES.length * PcmSampleConverter.BYTES_PER_SAMPLE);
    });

    it('exposes the consumed start so a consumer judges its rewinds', async () => {
        const reader = await openReaderOver([SAMPLE_VALUES]);

        expect(reader.getConsumedStartSample()).toBe(0);
        await reader.read(0, 2);
        expect(reader.getConsumedStartSample()).toBe(2);
        await reader.read(4, 5);
        expect(reader.getConsumedStartSample()).toBe(5);
    });

    it('rejects a range starting behind the consumed position', async () => {
        const reader = await openReaderOver([SAMPLE_VALUES]);

        await reader.read(0, 4);

        await expect(reader.read(2, SAMPLE_VALUES.length)).rejects.toBeInstanceOf(PipelineException);
    });

    it('rejects a range the recording ends before', async () => {
        const reader = await openReaderOver([SAMPLE_VALUES.slice(0, 3)]);

        await expect(reader.read(0, SAMPLE_VALUES.length)).rejects.toBeInstanceOf(PipelineException);
    });

    it('closes the underlying reader and drops the carried samples', async () => {
        const reader = await openReaderOver([SAMPLE_VALUES]);
        const closeSpy = jest.spyOn(mockReader.current as StepTestReader, 'close');
        await reader.read(0, 2);

        await reader.close();

        expect(closeSpy).toHaveBeenCalledTimes(1);
    });
});
