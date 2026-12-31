import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import { AudioFormat } from '@/Core/AudioFormat';
import type { Vad, VadConfig } from '@/InferenceModel/Vad';
import type { PcmSampleConverter } from '@/Math';
import { PipelinePhase, type PipelineStopwatch } from '../Value/PipelineStopwatch';
import { AudioCutter } from './AudioCutter';
import { VadFramer } from './VadFramer';
import type { AudioCutterPolicy } from './Value/AudioCutterPolicy';
import type { CutPhrase } from './Value/CutPhrase';
import type { VadProbabilityTrack } from '../../Entity/Value/VadProbabilityTrack';

/**
 * ResumableRecordingCutter - the recording cut of one background pass, held open
 * across jobs: each call consumes one decrypted chunk through the exact
 * production stack (VadFramer + Silero VAD + AudioCutter) and returns
 * the run inputs that chunk closed. The VAD state, the framer leftover and
 * the open phrase survive between calls, so the card is identical to an
 * uninterrupted run; the covered audio is tracked in samples, so the caller
 * paces its jobs by audio time. The cut belongs to one recording: any
 * internal error closes it, and the consumer replays from the beginning once
 * per interruption (a fresh cut is deterministic from a fresh VAD state).
 */
export class ResumableRecordingCutter {
    public static async open(
        vad: Vad,
        sampleConverter: PcmSampleConverter,
        cutterPolicy: AudioCutterPolicy,
        encryptedPath: string,
        probabilityTrack: VadProbabilityTrack | null = null,
    ): Promise<ResumableRecordingCutter> {
        if (probabilityTrack == null) {
            vad.reset();
        }
        const config: VadConfig = vad.getConfig();

        return new ResumableRecordingCutter(
            vad,
            await SecureRecorder.openDecryptedStream(encryptedPath),
            sampleConverter,
            new VadFramer(config.windowSamples),
            AudioCutter.createForVadConfig(config, cutterPolicy),
            probabilityTrack,
        );
    }

    private frameIndex = 0;
    private isDone = false;
    private isTailDone = false;
    private nbCoveredSamples = 0;
    private readonly speechProbabilities: number[] = [];
    private iterator: AsyncIterableIterator<DecryptedChunk> | null;

    private constructor(
        private readonly vad: Vad,
        private readonly reader: DecryptedStreamReader,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly framer: VadFramer,
        private readonly cutter: AudioCutter,
        private readonly probabilityTrack: VadProbabilityTrack | null,
    ) {
        this.iterator = reader[Symbol.asyncIterator]();
    }

    /** The audio the cut consumed so far, in milliseconds. */
    public getCoveredMs(): number {
        return AudioFormat.getDurationMs(this.nbCoveredSamples);
    }

    /** The speech probabilities this cut produced, one per VAD frame: empty
     * when the cut replayed a precomputed track instead of running the VAD. */
    public getSpeechProbabilities(): Float32Array {
        return Float32Array.from(this.speechProbabilities);
    }

    public isExhausted(): boolean {
        return this.isDone;
    }

    public isClosed(): boolean {
        return this.iterator === null;
    }

    /** Consumes ONE decrypted chunk through the VAD pipeline and returns the
     * run inputs it closed; empty once the stream is exhausted. Any internal
     * error closes the cut before rethrowing. */
    public async cutNextChunk(timings: PipelineStopwatch): Promise<CutPhrase[]> {
        if (this.isClosed() || this.isDone) {
            return [];
        }
        const callStartedAt = Date.now();
        const phasesBefore = timings.getPhasesMs();
        try {
            const next = await this.readNext();
            if (next == null) {
                this.isDone = true;

                return [];
            }

            return await this.runChunk(next, timings, callStartedAt, phasesBefore);
        } catch (error: unknown) {
            await this.close();
            throw error;
        }
    }

    /** Flushes the framing leftover and the open phrase at the end of the
     * stream; once per cut. */
    public async cutRemainder(timings: PipelineStopwatch): Promise<CutPhrase[]> {
        if (!this.isDone || this.isTailDone) {
            return [];
        }
        this.isTailDone = true;
        const callStartedAt = Date.now();
        const phasesBefore = timings.getPhasesMs();
        const finalInput = this.cutter.flushOpenPhrase();
        timings.attributeRemainderToDecrypt(callStartedAt, phasesBefore);

        return finalInput == null ? [] : [finalInput];
    }

    public async close(): Promise<void> {
        if (this.iterator === null) {
            return;
        }
        this.iterator = null;
        await this.reader.close();
    }

    private async readNext(): Promise<DecryptedChunk | null> {
        const iterator = this.iterator;
        if (iterator == null) {
            return null;
        }
        const next = await iterator.next();

        return next.done === true || next.value == null ? null : next.value;
    }

    private async runChunk(
        chunk: DecryptedChunk,
        timings: PipelineStopwatch,
        callStartedAt: number,
        phasesBefore: number,
    ): Promise<CutPhrase[]> {
        const samples = this.convertChunk(chunk, timings);
        this.nbCoveredSamples += samples.length;
        const runs: CutPhrase[] = [];
        for (const vadFrame of this.framer.frame(samples)) {
            const speechProbability = await this.getSpeechProbability(vadFrame, timings);
            const asrInput = this.cutOnVadFrame(vadFrame, speechProbability, timings);
            if (asrInput !== null) {
                runs.push(asrInput);
            }
        }
        timings.attributeRemainderToDecrypt(callStartedAt, phasesBefore);

        return runs;
    }

    private convertChunk(chunk: DecryptedChunk, timings: PipelineStopwatch): Float32Array {
        const startedAt = Date.now();
        const samples = this.sampleConverter.int16ToFloat32(this.sampleConverter.bytesToInt16(chunk.data));
        timings.add(PipelinePhase.Convert, Date.now() - startedAt);

        return samples;
    }

    private async getSpeechProbability(vadFrame: Float32Array, timings: PipelineStopwatch): Promise<number> {
        if (this.probabilityTrack !== null) {
            const startedAt = Date.now();
            const probability = this.probabilityTrack.getFrameProbability(this.frameIndex);
            this.frameIndex += 1;
            timings.add(PipelinePhase.Vad, Date.now() - startedAt);

            return probability;
        }
        const probability = await this.runVad(vadFrame, timings);
        this.speechProbabilities.push(probability);

        return probability;
    }

    private async runVad(vadFrame: Float32Array, timings: PipelineStopwatch): Promise<number> {
        const startedAt = Date.now();
        const probability = await this.vad.run(vadFrame);
        timings.add(PipelinePhase.Vad, Date.now() - startedAt);

        return probability;
    }

    private cutOnVadFrame(
        vadFrame: Float32Array,
        speechProbability: number,
        timings: PipelineStopwatch,
    ): CutPhrase | null {
        const startedAt = Date.now();
        const asrInput = this.cutter.cut(vadFrame, speechProbability);
        timings.add(PipelinePhase.Cut, Date.now() - startedAt);

        return asrInput;
    }
}
