import type { ProsodyMeasureKind } from '../../Measure/Value/ProsodyMeasureKind';
import type { ProsodyTrack } from '../../Measure/Value/ProsodyTrack';
import type { RejectedMeasure } from '../../Measure/Value/RejectedMeasure';
import type { ResponseDelaySummary } from '../../Measure/Value/ResponseDelaySummary';
import type { VoiceRegistryDistribution } from './VoiceRegistryDistribution';

/**
 * EncounterProsodyMeasurement - the acoustic measurement of one encounter,
 * before the habit comparison: measure values, rejected samples, patient
 * speech counts and curves. Missing samples leave a measure absent, never a zero.
 */
export class EncounterProsodyMeasurement {
    public static readonly MILLISECONDS_PER_MINUTE = 60_000;

    public constructor(
        public readonly values: ReadonlyMap<ProsodyMeasureKind, number>,
        public readonly rejected: readonly RejectedMeasure[],
        public readonly spokenMs: number,
        public readonly nbPatientTurns: number,
        public readonly nbVoicedPatientTurns: number,
        public readonly nbExcludedTurns: number,
        public readonly responseDelay: ResponseDelaySummary | null,
        public readonly hasSufficientVoicedCoverage: boolean,
        public readonly dspVersion: string,
        public readonly modelVersion: string,
        public readonly pitch: ProsodyTrack,
        public readonly articulation: ProsodyTrack,
        public readonly intensity: ProsodyTrack,
        public readonly durationMs: number,
        public readonly signalToNoiseDb: number | null = null,
        public readonly deviceModel = '',
        /** Observable registers of the encounter, computed at reading time from the persisted rows. */
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
    ) {}

    public getSpokenMinutes(): number {
        return Math.floor(this.spokenMs / EncounterProsodyMeasurement.MILLISECONDS_PER_MINUTE);
    }

    public getValueOf(kind: ProsodyMeasureKind): number | null {
        return this.values.get(kind) ?? null;
    }

    /** The recording's acoustic quality, attached by the reading loader from the persisted quality row. */
    public withAcousticQuality(signalToNoiseDb: number | null, deviceModel: string): EncounterProsodyMeasurement {
        return new EncounterProsodyMeasurement(
            this.values,
            this.rejected,
            this.spokenMs,
            this.nbPatientTurns,
            this.nbVoicedPatientTurns,
            this.nbExcludedTurns,
            this.responseDelay,
            this.hasSufficientVoicedCoverage,
            this.dspVersion,
            this.modelVersion,
            this.pitch,
            this.articulation,
            this.intensity,
            this.durationMs,
            signalToNoiseDb,
            deviceModel,
            this.voiceRegistries,
        );
    }
}
