import { AudioFormat } from '@/Core/AudioFormat';
import type { Vad } from '@/InferenceModel/Vad';
import { VadFramer } from '../../Cut/VadFramer';
import { VoiceActivityFrame } from './Value/VoiceActivityFrame';
import { VoiceActivityTrace } from './Value/VoiceActivityTrace';
import { VoicedInterval } from './Value/VoicedInterval';

/**
 * VoiceActivityTraceAccumulator - the working object of one Silero stream pass:
 * frames the chunks into 32 ms windows, runs the model and closes the voiced
 * runs with the same 0.5 / 0.35 hysteresis.
 */
export class VoiceActivityTraceAccumulator {
    public static readonly VOICED_THRESHOLD = 0.5;
    public static readonly SILENCE_THRESHOLD = 0.35;

    private readonly framer: VadFramer;
    private readonly frames: VoiceActivityFrame[] = [];
    private consumedSamples = 0;

    public constructor(private readonly vad: Vad) {
        this.framer = new VadFramer(vad.getConfig().windowSamples);
        vad.reset();
    }

    public async consume(samples: Float32Array): Promise<void> {
        for (const frame of this.framer.frame(samples)) {
            const probability = await this.vad.run(frame);
            this.frames.push(this.buildActivityFrame(this.consumedSamples, frame.length, probability));
            this.consumedSamples += frame.length;
        }
    }

    public buildTrace(): VoiceActivityTrace {
        const intervals: VoicedInterval[] = [];
        let openInterval: VoicedInterval | null = null;
        for (const frame of this.frames) {
            if (openInterval === null) {
                if (frame.probability >= VoiceActivityTraceAccumulator.VOICED_THRESHOLD) {
                    openInterval = new VoicedInterval(frame.startMs, frame.endMs);
                }
                continue;
            }
            if (frame.probability < VoiceActivityTraceAccumulator.SILENCE_THRESHOLD) {
                intervals.push(openInterval);
                openInterval = null;
                continue;
            }
            openInterval = new VoicedInterval(openInterval.startMs, frame.endMs);
        }
        if (openInterval !== null) {
            intervals.push(openInterval);
        }

        return new VoiceActivityTrace(intervals);
    }

    private buildActivityFrame(consumedSamples: number, frameLength: number, probability: number): VoiceActivityFrame {
        return new VoiceActivityFrame(
            Math.round(AudioFormat.getDurationMsOf(consumedSamples)),
            Math.round(AudioFormat.getDurationMsOf(consumedSamples + frameLength)),
            probability,
        );
    }
}
