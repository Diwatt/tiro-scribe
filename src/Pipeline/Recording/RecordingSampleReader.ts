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
        const pieces: Float32Array[] = [];
        let available = this.carryStart + this.carry.length;
        while (available < endSample) {
            const next = await this.iterator.next();
            if (next.done === true || next.value == null) {
                throw new PipelineException(
                    `Recording ends before the requested samples (${available} < ${endSample})`,
                );
            }
            const samples = this.sampleConverter.int16ToFloat32(this.sampleConverter.bytesToInt16(next.value.data));
            pieces.push(samples);
            available += samples.length;
        }
        this.appendCarriedSamples(pieces);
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

    /** Merges the chunks read in one call once instead of copying the growing
     * carry on every chunk: a segment spanning many encrypted blocks stays O(n). */
    private appendCarriedSamples(pieces: readonly Float32Array[]): void {
        if (pieces.length === 0) {
            return;
        }
        let nbAdded = 0;
        for (const piece of pieces) {
            nbAdded += piece.length;
        }
        const merged = new Float32Array(this.carry.length + nbAdded);
        merged.set(this.carry);
        let offset = this.carry.length;
        for (const piece of pieces) {
            merged.set(piece, offset);
            offset += piece.length;
        }
        this.carry = merged;
    }

    private dropCarriedSamples(): void {
        this.carry = new Float32Array(0);
    }
}
