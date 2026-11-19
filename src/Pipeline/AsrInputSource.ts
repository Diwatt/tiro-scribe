import type { Vad } from '@/InferenceModel/Model';
import type { PcmSampleConverter } from '@/Math';
import type { AsrRunInput } from './Cut/AsrRunInput';
import type { AudioCutterPolicy } from './Cut/AudioCutterPolicy';
import type { PipelineTimings } from './PipelineTimings';
import { AsrInputPull } from './AsrInputPull';

/**
 * AsrInputSource - the shared pull path of every pass: opens the encrypted
 * recording, decrypts and converts chunks, frames them into VAD windows and
 * hands out each AsrRunInput the AudioCutter closes. Two lifecycles over the
 * same stack: pull() is the one-shot generator of the live passes (always
 * closed, even when the consumer stops early), openPull() is the open pull of
 * the deferred pass (AsrInputPull, held across units, closed by its owner).
 * The caller owns the PipelineTimings it passes in (decrypt, convert, vad and
 * cut are tracked here; pass a throwaway instance when not tracked).
 */
export class AsrInputSource {
    public constructor(
        private readonly vad: Vad,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly cutterPolicy: AudioCutterPolicy,
    ) {}

    /** The open pull of one recording: the deferred pass holds it across units
        and closes it when the pass stops or drains. */
    public async openPull(encryptedPath: string): Promise<AsrInputPull> {
        return AsrInputPull.open(this.vad, this.sampleConverter, this.cutterPolicy, encryptedPath);
    }

    /** Pulls the recording through the VAD framing and cutting pipeline and
        yields every AsrRunInput the cutter closes; the reader is always
        closed, even when the consumer stops early. */
    public async *pull(encryptedPath: string, timings: PipelineTimings): AsyncGenerator<AsrRunInput> {
        const pull = await this.openPull(encryptedPath);
        try {
            while (!pull.isExhausted()) {
                for (const asrInput of await pull.pullChunk(timings)) {
                    yield asrInput;
                }
            }
            for (const asrInput of await pull.flushTail(timings)) {
                yield asrInput;
            }
        } finally {
            await pull.close();
        }
    }
}
