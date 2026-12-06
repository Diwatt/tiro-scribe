import { ErrorCode } from './ErrorCode';
import { ErrorNormalizer } from './ErrorNormalizer';
import type { LivePcmChunk } from './Type/LivePcmChunk';
import type { NativeRecorderModule, SecureRecorderError } from './Type';

/**
 * LivePcmStreamReader - object handle on the native live pcm absorber of the
 * running recording. readNext() returns a continuous item stream: a capture
 * lot with its absolute start sample, a gap marker for every sample range the
 * live consumer never received (queue saturation, or samples captured before
 * the stream was opened), an idle signal, or the ended signal once the session
 * finished. close() stops the absorber. The stream id never leaves
 * this class.
 */
export class LivePcmStreamReader {
    private static readonly errorNormalizer = new ErrorNormalizer();

    private expectedSample = 0;
    private pendingGap: LivePcmChunk | null = null;

    private constructor(
        private readonly nativeModule: NativeRecorderModule,
        private readonly streamId: string,
    ) {}

    public static async open(nativeModule: NativeRecorderModule): Promise<LivePcmStreamReader> {
        try {
            const streamId = await nativeModule.startLivePcmStream();

            return new LivePcmStreamReader(nativeModule, streamId);
        } catch (error) {
            throw LivePcmStreamReader.normalize(error);
        }
    }

    public async readNext(): Promise<LivePcmChunk> {
        const queued = this.pendingGap;
        if (queued !== null) {
            this.pendingGap = null;

            return queued;
        }

        const chunk = await this.pullNext();
        if (chunk.kind === 'samples' && chunk.startSample !== undefined && chunk.startSample > this.expectedSample) {
            const gap: LivePcmChunk = {
                kind: 'gap',
                startSample: this.expectedSample,
                nbSamples: chunk.startSample - this.expectedSample,
            };
            this.pendingGap = chunk;

            return gap;
        }

        return this.alignToExpected(chunk);
    }

    public async close(): Promise<void> {
        try {
            return await this.nativeModule.stopLivePcmStream(this.streamId);
        } catch (error) {
            throw LivePcmStreamReader.normalize(error);
        }
    }

    private async pullNext(): Promise<LivePcmChunk> {
        try {
            return await this.nativeModule.readLivePcmChunk(this.streamId);
        } catch (error) {
            throw LivePcmStreamReader.normalize(error);
        }
    }

    /** Every emitted item carries its position in the shared sample counter:
     * a native gap is re-anchored on the expected sample so the consumer's
     * position never drifts from the encrypted recording's timeline. */
    private alignToExpected(chunk: LivePcmChunk): LivePcmChunk {
        if (chunk.kind === 'samples' && chunk.data !== undefined) {
            this.expectedSample += chunk.data.length / LivePcmStreamReader.BYTES_PER_SAMPLE;

            return chunk;
        }
        if (chunk.kind === 'gap' && chunk.nbSamples !== undefined && chunk.nbSamples > 0) {
            const aligned: LivePcmChunk = { kind: 'gap', startSample: this.expectedSample, nbSamples: chunk.nbSamples };
            this.expectedSample += chunk.nbSamples;

            return aligned;
        }

        return chunk;
    }

    private static normalize(error: unknown): SecureRecorderError {
        return LivePcmStreamReader.errorNormalizer.createError(
            ErrorCode.RecordingFailed,
            error instanceof Error ? error.message : String(error),
            error,
        );
    }

    private static readonly BYTES_PER_SAMPLE = 2;
}
