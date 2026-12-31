import type { Vad } from '@/InferenceModel/Vad';
import type { PcmSampleConverter } from '@/Math';
import type { PipelineStopwatch } from '../Value/PipelineStopwatch';
import { ResumableRecordingCutter } from './ResumableRecordingCutter';
import type { AudioCutterPolicy } from './Value/AudioCutterPolicy';
import type { CutPhrase } from './Value/CutPhrase';
import type { VadProbabilityTrack } from '../../Entity/Value/VadProbabilityTrack';

/**
 * RecordingCutter - the shared cut path of every pass: opens the encrypted
 * recording, decrypts and converts chunks, frames them into VAD segments and
 * hands out each CutPhrase the AudioCutter closes. Two lifecycles over the
 * same stack: cutAll() is the one-shot generator of the live passes (always
 * closed, even when the consumer stops early), open() is the open cut of
 * the background pass (ResumableRecordingCutter, held across jobs, closed by its owner).
 * The caller owns the PipelineStopwatch it passes in (decrypt, convert, vad and
 * cut are tracked here; pass a throwaway instance when not tracked).
 */
export class RecordingCutter {
    public constructor(
        private readonly vad: Vad,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly cutterPolicy: AudioCutterPolicy,
        private readonly probabilityTrack: VadProbabilityTrack | null = null,
    ) {}

    /** The open cut of one recording: the background pass holds it across jobs
        and closes it when the pass stops or finishes. */
    public async open(encryptedPath: string): Promise<ResumableRecordingCutter> {
        return ResumableRecordingCutter.open(
            this.vad,
            this.sampleConverter,
            this.cutterPolicy,
            encryptedPath,
            this.probabilityTrack,
        );
    }

    /** Cuts the whole recording through the VAD framing pipeline and
        yields every CutPhrase the cutter closes; the reader is always
        closed, even when the consumer stops early. */
    public async *cutAll(encryptedPath: string, timings: PipelineStopwatch): AsyncGenerator<CutPhrase> {
        const recordingCut = await this.open(encryptedPath);
        try {
            while (!recordingCut.isExhausted()) {
                for (const asrInput of await recordingCut.cutNextChunk(timings)) {
                    yield asrInput;
                }
            }
            for (const asrInput of await recordingCut.cutRemainder(timings)) {
                yield asrInput;
            }
        } finally {
            await recordingCut.close();
        }
    }
}
