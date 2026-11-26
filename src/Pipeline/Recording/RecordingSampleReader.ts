import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import { PipelineException } from '@/Exception';
import type { PcmSampleConverter } from '@/Math';

/**
 * RecordingSampleReader - reads exactly the [startSample, endSample) float
 * samples requested out of one open decrypted recording, strictly sequentially:
 * samples read past the request stay in a carry buffer for the next read, so
 * the recording is consumed once even when segments are transcribed one by one.
 * Every request starts at or after the read position - never backwards.
 */
export class RecordingSampleReader {
    public static async open(encryptedPath: string, sampleConverter: PcmSampleConverter): Promise<RecordingSampleReader> {
        return new RecordingSampleReader(await SecureRecorder.openDecryptedStream(encryptedPath), sampleConverter);
    }

    private carry: Float32Array;
    private carryStart: number;
    private readonly iterator: AsyncIterableIterator<DecryptedChunk>;
    private readonly reader: DecryptedStreamReader;

    public constructor(reader: DecryptedStreamReader, private readonly sampleConverter: PcmSampleConverter) {
        this.reader = reader;
        this.iterator = reader[Symbol.asyncIterator]();
        this.carry = new Float32Array(0);
        this.carryStart = 0;
    }

    public async read(startSample: number, endSample: number): Promise<Float32Array> {
        if (startSample < this.carryStart) {
            throw new PipelineException(`Request starts behind the consumed stream (${startSample} < ${this.carryStart})`);
        }
        while (this.carryStart + this.carry.length < endSample) {
            const next = await this.iterator.next();
            if (next.done === true || next.value == null) {
                throw new PipelineException(
                    `Recording ends before the requested samples (${this.carryStart + this.carry.length} < ${endSample})`,
                );
            }
            const samples = this.sampleConverter.int16ToFloat32(this.sampleConverter.bytesToInt16(next.value.data));
            this.appendCarriedSamples(samples);
        }
        const from = startSample - this.carryStart;
        const to = endSample - this.carryStart;
        const slice = this.carry.slice(from, to);
        this.carry = this.carry.slice(to);
        this.carryStart += to;

        return slice;
    }

    /** The sample position the stream was read up to: the consumer judges a
     * reopen against it (past it, the reader is re-opened, never rewound). */
    public getReadPosition(): number {
        return this.carryStart;
    }

    public async close(): Promise<void> {
        await this.reader.close();
        this.dropCarriedSamples();
    }

    private appendCarriedSamples(samples: Float32Array): void {
        const merged = new Float32Array(this.carry.length + samples.length);
        merged.set(this.carry);
        merged.set(samples, this.carry.length);
        this.carry = merged;
    }

    private dropCarriedSamples(): void {
        this.carry = new Float32Array(0);
    }
}
