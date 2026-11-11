import type { HabitStatus } from './HabitStatus';
import type { JointShift } from './JointShift';
import type { RejectedMeasure } from './RejectedMeasure';
import type { VoiceMeasure, VoiceMeasureGroup } from './VoiceMeasure';
import type { VoiceTrack } from './VoiceTrack';

/** Everything the Voice tab shows for one encounter: habit comparison, then curves of the encounter. */
export class EncounterVoice {
    public static readonly SLOW_PACE_BELOW = 100;

    private constructor(
        public readonly status: HabitStatus,
        public readonly measures: ReadonlyArray<VoiceMeasure>,
        public readonly jointShift: JointShift | null,
        public readonly rejected: ReadonlyArray<RejectedMeasure>,
        public readonly pitch: VoiceTrack,
        public readonly pace: VoiceTrack,
        public readonly intensity: VoiceTrack,
        public readonly durationMinutes: number,
    ) {}

    public static create(
        status: HabitStatus,
        measures: ReadonlyArray<VoiceMeasure>,
        jointShift: JointShift | null,
        rejected: ReadonlyArray<RejectedMeasure>,
        pitch: VoiceTrack,
        pace: VoiceTrack,
        intensity: VoiceTrack,
        durationMinutes: number,
    ): EncounterVoice {
        return new EncounterVoice(status, measures, jointShift, rejected, pitch, pace, intensity, durationMinutes);
    }

    public getMeasuresOf(group: VoiceMeasureGroup): ReadonlyArray<VoiceMeasure> {
        return this.measures.filter((measure) => measure.getGroup() === group);
    }

    public getNbOutOfHabit(): number {
        return this.measures.filter((measure) => measure.isOutOfHabit()).length;
    }

    public getNbPersistent(): number {
        return this.measures.filter((measure) => measure.isOutOfHabit() && measure.trend?.isPersistent()).length;
    }
}
