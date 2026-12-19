import type { EncounterSignalToNoiseReading } from './EncounterSignalToNoiseReading';
import type { VoiceActivityTrace } from './VoiceActivityTrace';

/** One acoustic-quality pass over the recording: the voiced trace and its signal-to-noise reading. */
export class EncounterAcousticQualityReading {
    public constructor(
        public readonly trace: VoiceActivityTrace,
        public readonly signalToNoise: EncounterSignalToNoiseReading | null,
    ) {}
}
