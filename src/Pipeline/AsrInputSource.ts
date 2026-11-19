import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import type { Vad, VadConfig } from '@/InferenceModel/Model';
import type { PcmSampleConverter } from '@/Math';
import type { AsrRunInput } from './Cut/AsrRunInput';
import { AudioCutter } from './Cut/AudioCutter';
import type { AudioCutterPolicy } from './Cut/AudioCutterPolicy';
import type { PipelineTimings } from './PipelineTimings';
import { VadWindowFramer } from './Cut/VadWindowFramer';

/**
 * AsrInputSource - the shared pull path of every pass: opens the encrypted
 * recording, decrypts and converts chunks, frames them into VAD windows and
 * yields each AsrRunInput as the AudioCutter closes it. The reader is always
 * closed, even when the consumer stops early. The caller owns the
 * PipelineTimings it passes in (decrypt, convert, vad and cut are tracked
 * here; pass a throwaway instance when not tracked).
 */
export class AsrInputSource {
    public constructor(
        private readonly vad: Vad,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly cutterPolicy: AudioCutterPolicy,
    ) {}

    /** Pulls the recording through the VAD framing and cutting pipeline and
        yields every AsrRunInput the cutter closes. */
    public async *pull(encryptedPath: string, timings: PipelineTimings): AsyncGenerator<AsrRunInput> {
        const config = this.vad.getConfig();
        this.vad.reset();
        const framer = this.buildFramer(config);
        const cutter = AudioCutter.createForVadConfig(config, this.cutterPolicy);
        const reader = await this.openReader(encryptedPath);
        const pullStartedAt = Date.now();

        try {
            for await (const chunk of reader) {
                yield* this.pullChunk(chunk, framer, cutter, timings);
            }

            yield* this.pullTail(framer, cutter, timings, pullStartedAt);
        } finally {
            await reader.close();
        }
    }

    private buildFramer(config: VadConfig): VadWindowFramer {
        return new VadWindowFramer(config.windowSamples);
    }

    private openReader(encryptedPath: string): Promise<DecryptedStreamReader> {
        return SecureRecorder.openDecryptedStream(encryptedPath);
    }

    /** Pulls every VAD window of one decrypted chunk through the pipeline and
        yields the run inputs the cutter closes on them. */
    private async *pullChunk(
        chunk: DecryptedChunk,
        framer: VadWindowFramer,
        cutter: AudioCutter,
        timings: PipelineTimings,
    ): AsyncGenerator<AsrRunInput> {
        const samples = this.convertChunk(chunk, timings);

        for (const vadWindow of framer.frame(samples)) {
            const speechProbability = await this.runVad(vadWindow, timings);
            const asrInput = this.cutOnVadWindow(cutter, vadWindow, speechProbability, timings);
            if (asrInput !== null) {
                yield asrInput;
            }
        }
    }

    /** Takes the framing leftover, accounts the native pull wall time and
        yields the last run input still open. */
    private async *pullTail(
        framer: VadWindowFramer,
        cutter: AudioCutter,
        timings: PipelineTimings,
        pullStartedAt: number,
    ): AsyncGenerator<AsrRunInput> {
        framer.takeLeftover();
        timings.addDecrypt(Date.now() - pullStartedAt - timings.getPhasesMs());

        const finalInput = cutter.flushOpenPhrase();
        if (finalInput !== null) {
            yield finalInput;
        }
    }

    private convertChunk(chunk: DecryptedChunk, timings: PipelineTimings): Float32Array {
        const startedAt = Date.now();
        const samples = this.sampleConverter.int16ToFloat32(this.sampleConverter.bytesToInt16(chunk.data));
        timings.addConvert(Date.now() - startedAt);

        return samples;
    }

    private async runVad(vadWindow: Float32Array, timings: PipelineTimings): Promise<number> {
        const startedAt = Date.now();
        const probability = await this.vad.run(vadWindow);
        timings.addVad(Date.now() - startedAt);

        return probability;
    }

    private cutOnVadWindow(
        cutter: AudioCutter,
        vadWindow: Float32Array,
        speechProbability: number,
        timings: PipelineTimings,
    ): AsrRunInput | null {
        const startedAt = Date.now();
        const asrInput = cutter.cut(vadWindow, speechProbability);
        timings.addCut(Date.now() - startedAt);

        return asrInput;
    }
}
