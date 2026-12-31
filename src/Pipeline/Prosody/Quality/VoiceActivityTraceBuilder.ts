import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { VadProbabilityTrack } from '@/Entity/Value/VadProbabilityTrack';
import type { Vad } from '@/InferenceModel/Vad';
import type { RecordingSampleReader } from '../../Recording/RecordingSampleReader';
import { AudioChunkLayout } from '../Value/AudioChunkLayout';
import { VoiceActivityTrace } from './Value/VoiceActivityTrace';
import { VoiceActivityTraceAccumulator } from './VoiceActivityTraceAccumulator';

/**
 * VoiceActivityTraceBuilder - reads Silero speech probabilities for every
 * 32 ms frame of the encounter, then opens a voiced interval at >= 0.5 and keeps
 * it open until a frame falls below 0.35. The model state is reset before the
 * stream, so a replay is deterministic.
 */
export class VoiceActivityTraceBuilder {
    public static readonly CHUNK_MS = 20_000;
    public static readonly VOICED_THRESHOLD = VoiceActivityTraceAccumulator.VOICED_THRESHOLD;
    public static readonly SILENCE_THRESHOLD = VoiceActivityTraceAccumulator.SILENCE_THRESHOLD;

    public async build(
        encounter: Encounter,
        reader: RecordingSampleReader,
        vad: Vad,
    ): Promise<VoiceActivityTrace> {
        const durationMs = encounter.getTotalDuration();
        if (durationMs <= 0) {
            return new VoiceActivityTrace([]);
        }
        const accumulator = this.createAccumulator(vad);
        const chunkLayout = AudioChunkLayout.fromDurations(durationMs, VoiceActivityTraceBuilder.CHUNK_MS);
        for (let index = 0; index < chunkLayout.getNbChunks(); index++) {
            const samples = await reader.read(
                chunkLayout.getChunkStartSample(index),
                chunkLayout.getChunkEndSample(index),
            );
            await accumulator.consume(samples);
        }

        return accumulator.buildTrace();
    }

    public createAccumulator(vad: Vad, probabilityTrack: VadProbabilityTrack | null = null): VoiceActivityTraceAccumulator {
        return new VoiceActivityTraceAccumulator(vad, probabilityTrack);
    }
}

Container.register(VoiceActivityTraceBuilder, () => new VoiceActivityTraceBuilder());
