import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { Vad } from '@/InferenceModel/Vad';
import type { RecordingSampleReader } from '../../Recording/RecordingSampleReader';
import { AudioChunkLayout } from '../Value/AudioChunkLayout';
import { EncounterSignalToNoiseAnalyzer } from './EncounterSignalToNoiseAnalyzer';
import { EncounterAcousticQualityReading } from './Value/EncounterAcousticQualityReading';
import type { EncounterChunkLevels } from './Value/EncounterChunkLevels';
import { VoiceActivityTrace } from './Value/VoiceActivityTrace';
import { VoiceActivityTraceBuilder } from './VoiceActivityTraceBuilder';

/**
 * EncounterAcousticQualityMeasurer - one sequential pass over the recording
 * feeds both the Silero voice activity accumulator and the RMS chunk levels;
 * the trace is classified against the levels once the stream ends, so the
 * recording is read and decrypted exactly once.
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
    ): Promise<EncounterAcousticQualityReading> {
        const durationMs = encounter.getTotalDuration();
        if (durationMs <= 0) {
            return new EncounterAcousticQualityReading(new VoiceActivityTrace([]), null);
        }

        const accumulator = this.traceBuilder.createAccumulator(vad);
        const chunkLayout = AudioChunkLayout.fromDurations(durationMs, VoiceActivityTraceBuilder.CHUNK_MS);
        const chunkLevels: EncounterChunkLevels[] = [];
        for (let index = 0; index < chunkLayout.getNbChunks(); index++) {
            const samples = await reader.read(
                chunkLayout.getChunkStartSampleOf(index),
                chunkLayout.getChunkEndSampleOf(index),
            );
            await accumulator.consume(samples);
            chunkLevels.push(this.signalToNoiseAnalyzer.measureChunk(samples, chunkLayout.getChunkStartMsOf(index)));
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
