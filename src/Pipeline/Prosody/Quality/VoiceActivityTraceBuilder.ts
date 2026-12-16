import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { Vad } from '@/InferenceModel/Vad';
import { VadFramer } from '../../Cut/VadFramer';
import type { RecordingSampleReader } from '../../Recording/RecordingSampleReader';
import { AudioChunkLayout } from '../Value/AudioChunkLayout';
import { VoiceActivityFrame } from './Value/VoiceActivityFrame';
import { VoiceActivityTrace } from './Value/VoiceActivityTrace';
import { VoicedInterval } from './Value/VoicedInterval';

/**
 * VoiceActivityTraceBuilder - reads Silero speech probabilities for every
 * 32 ms frame of the encounter, then opens a voiced interval at >= 0.5 and keeps
 * it open until a frame falls below 0.35. The model state is reset before the
 * stream, so a replay is deterministic.
 */
export class VoiceActivityTraceBuilder {
    public static readonly CHUNK_MS = 20_000;
    public static readonly VOICED_THRESHOLD = 0.5;
    public static readonly SILENCE_THRESHOLD = 0.35;

    public async build(
        encounter: Encounter,
        reader: RecordingSampleReader,
        vad: Vad,
    ): Promise<VoiceActivityTrace> {
        const durationMs = encounter.getTotalDuration();
        if (durationMs <= 0) {
            return new VoiceActivityTrace([]);
        }
        vad.reset();
        const activityFrames = await this.readActivityFrames(encounter, reader, vad);
        const intervals = this.getVoicedIntervalsOf(activityFrames);

        return new VoiceActivityTrace(intervals);
    }

    private buildActivityFrame(consumedSamples: number, frameLength: number, probability: number): VoiceActivityFrame {
        return new VoiceActivityFrame(
            Math.round(AudioFormat.getDurationMsOf(consumedSamples)),
            Math.round(AudioFormat.getDurationMsOf(consumedSamples + frameLength)),
            probability,
        );
    }

    private getVoicedIntervalsOf(frames: readonly VoiceActivityFrame[]): VoicedInterval[] {
        const intervals: VoicedInterval[] = [];
        let openInterval: VoicedInterval | null = null;
        for (const frame of frames) {
            if (openInterval === null) {
                if (frame.probability >= VoiceActivityTraceBuilder.VOICED_THRESHOLD) {
                    openInterval = new VoicedInterval(frame.startMs, frame.endMs);
                }
                continue;
            }
            if (frame.probability < VoiceActivityTraceBuilder.SILENCE_THRESHOLD) {
                intervals.push(openInterval);
                openInterval = null;
                continue;
            }
            openInterval = new VoicedInterval(openInterval.startMs, frame.endMs);
        }
        if (openInterval !== null) {
            intervals.push(openInterval);
        }

        return intervals;
    }

    private async readActivityFrames(
        encounter: Encounter,
        reader: RecordingSampleReader,
        vad: Vad,
    ): Promise<VoiceActivityFrame[]> {
        const chunkLayout = AudioChunkLayout.fromDurations(
            encounter.getTotalDuration(),
            VoiceActivityTraceBuilder.CHUNK_MS,
        );
        const framer = new VadFramer(vad.getConfig().windowSamples);
        const frames: VoiceActivityFrame[] = [];
        let consumedSamples = 0;
        for (let index = 0; index < chunkLayout.getNbChunks(); index++) {
            const samples = await reader.read(
                chunkLayout.getChunkStartSampleOf(index),
                chunkLayout.getChunkEndSampleOf(index),
            );
            for (const frame of framer.frame(samples)) {
                const probability = await vad.run(frame);
                frames.push(this.buildActivityFrame(consumedSamples, frame.length, probability));
                consumedSamples += frame.length;
            }
        }

        return frames;
    }
}

Container.register(VoiceActivityTraceBuilder, () => new VoiceActivityTraceBuilder());
