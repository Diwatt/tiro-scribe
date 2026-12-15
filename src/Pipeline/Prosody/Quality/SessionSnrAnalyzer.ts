import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import type { RecordingSampleReader } from '../../Recording/RecordingSampleReader';
import { SessionSnrAccumulator } from './SessionSnrAccumulator';
import { SessionSnrReading } from './Value/SessionSnrReading';

/**
 * SessionSnrAnalyzer - reads the whole recording in successive 20 s chunks so
 * the PCM never sits in memory at once, feeds every chunk to a fresh
 * accumulator and returns the session speech-over-noise reading. An encounter
 * without vad phrase or declared duration has no measurable speech: none.
 */
export class SessionSnrAnalyzer {
    public static readonly CHUNK_MS = 20_000;

    public async analyze(
        encounter: Encounter,
        phrases: readonly SpokenPhrase[],
        reader: RecordingSampleReader,
    ): Promise<SessionSnrReading> {
        const durationMs = encounter.getTotalDuration();
        if (durationMs <= 0 || phrases.length === 0) {
            return SessionSnrReading.none();
        }
        const accumulator = new SessionSnrAccumulator(phrases);
        const totalSamples = Math.round(AudioFormat.getNbSamplesOf(durationMs));
        const chunkSamples = Math.max(1, Math.round(AudioFormat.getNbSamplesOf(SessionSnrAnalyzer.CHUNK_MS)));
        for (let startSample = 0; startSample < totalSamples; startSample += chunkSamples) {
            const endSample = Math.min(totalSamples, startSample + chunkSamples);
            const samples = await reader.read(startSample, endSample);
            accumulator.addChunk(samples, AudioFormat.getDurationMsOf(startSample));
        }

        return accumulator.getReading();
    }
}

Container.register(SessionSnrAnalyzer, () => new SessionSnrAnalyzer());
