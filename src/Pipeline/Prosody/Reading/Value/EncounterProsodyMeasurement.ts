import type { ProsodyAggregate } from '../../Measure/Value/ProsodyAggregate';
import type { ProsodyMeasureKind } from '../../Measure/Value/ProsodyMeasureKind';
import type { ProsodyTrackSet } from '../../Measure/Value/ProsodyTrackSet';
import type { RejectedMeasure } from '../../Measure/Value/RejectedMeasure';
import type { EncounterTimeline } from './EncounterTimeline';
import type { MeasureProvenance } from './MeasureProvenance';
import type { TurnCoverage } from './TurnCoverage';
import type { VoiceRegisterDistribution } from './VoiceRegisterDistribution';

/**
 * EncounterProsodyMeasurement - the acoustic measurement of one encounter,
 * before the habit comparison: measure values, rejected samples, speech counts
 * and curves. Missing samples leave a measure absent, never a zero.
 */
export class EncounterProsodyMeasurement {
    public static readonly MILLISECONDS_PER_MINUTE = 60_000;

    public constructor(
        public readonly aggregate: ProsodyAggregate,
        public readonly rejected: readonly RejectedMeasure[],
        public readonly timeline: EncounterTimeline,
        public readonly turnCoverage: TurnCoverage,
        public readonly provenance: MeasureProvenance,
        public readonly tracks: ProsodyTrackSet,
        public readonly voiceRegistries: VoiceRegisterDistribution | null,
    ) {}

    public getSpokenMinutes(): number {
        return Math.floor(this.timeline.spokenMs / EncounterProsodyMeasurement.MILLISECONDS_PER_MINUTE);
    }

    public getValue(kind: ProsodyMeasureKind): number | null {
        return this.aggregate.values.get(kind) ?? null;
    }

    /** The recording's acoustic quality, attached by the reading loader from the persisted quality row. */
    public withAcousticQuality(signalToNoiseDb: number | null, deviceModel: string): EncounterProsodyMeasurement {
        return new EncounterProsodyMeasurement(
            this.aggregate,
            this.rejected,
            this.timeline,
            this.turnCoverage,
            this.provenance.withAcousticQuality(signalToNoiseDb, deviceModel),
            this.tracks,
            this.voiceRegistries,
        );
    }
}
