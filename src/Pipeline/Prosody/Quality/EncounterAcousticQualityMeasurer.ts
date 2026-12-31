import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { VadProbabilityTrack } from '@/Entity/Value/VadProbabilityTrack';
import type { Vad } from '@/InferenceModel/Vad';
import type { RecordingSampleReader } from '../../Recording/RecordingSampleReader';
import { AudioChunkLayout } from '../Value/AudioChunkLayout';
import { EncounterSignalToNoiseAnalyzer } from './EncounterSignalToNoiseAnalyzer';
import type { ChunkLevelTrack } from './Value/ChunkLevelTrack';
import { EncounterAcousticQualityReading } from './Value/EncounterAcousticQualityReading';
import { VoiceActivityTrace } from './Value/VoiceActivityTrace';
import { VoiceActivityTraceBuilder } from './VoiceActivityTraceBuilder';

/**
 * EncounterAcousticQualityMeasurer - one sequential read of the recording
 * feeds the voice activity and the RMS chunk levels; a persisted vad track
 * replays the voice activity without calling Silero, otherwise the model runs.
 */
export class EncounterAcousticQualityMeasurer {
    public constructor(
        private readonly traceBuilder: VoiceActivityTraceBuilder,
        private readonly signalToNoiseAnalyzer: EncounterSignalToNoiseAnalyzer,
    ) {}

    public async measure(
        encounter: Encounter,
        reader: RecordingSampleReader,
        vad: Vad,
        probabilityTrack: VadProbabilityTrack | null = null,
    ): Promise<EncounterAcousticQualityReading> {
        const durationMs = encounter.getTotalDuration();
        if (durationMs <= 0) {
            return new EncounterAcousticQualityReading(new VoiceActivityTrace([]), null);
        }

        const accumulator = this.traceBuilder.createAccumulator(vad, probabilityTrack);
        const chunkLayout = AudioChunkLayout.fromDurations(durationMs, VoiceActivityTraceBuilder.CHUNK_MS);
        const chunkLevels: ChunkLevelTrack[] = [];
        for (let index = 0; index < chunkLayout.getNbChunks(); index++) {
            const samples = await reader.read(
                chunkLayout.getChunkStartSample(index),
                chunkLayout.getChunkEndSample(index),
            );
            await accumulator.consume(samples);
            chunkLevels.push(this.signalToNoiseAnalyzer.measureChunk(samples, chunkLayout.getChunkStartMs(index)));
        }
        const trace = accumulator.buildTrace();
        const signalToNoise = this.signalToNoiseAnalyzer.readFromChunkLevels(trace, chunkLevels);

        return new EncounterAcousticQualityReading(trace, signalToNoise);
    }
}

Container.register(
    EncounterAcousticQualityMeasurer,
    () =>
        new EncounterAcousticQualityMeasurer(
            Container.get(VoiceActivityTraceBuilder),
            Container.get(EncounterSignalToNoiseAnalyzer),
        ),
);
