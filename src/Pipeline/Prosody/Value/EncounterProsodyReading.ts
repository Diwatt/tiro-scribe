import type { ProsodyMeasureKind } from './ProsodyMeasureKind';
import type { ProsodyTrack } from './ProsodyTrack';
import type { RejectedMeasure } from './RejectedMeasure';
import type { ResponseDelaySummary } from './ResponseDelaySummary';

/**
 * EncounterProsodyReading - what one encounter yields before any habit
 * comparison: the value of every measurable voice measure, the values quality
 * control rejected, the subject's speech facts the patient baseline filters on
 * and the three curves. Measures with no supporting sample are absent from the
 * map, never a zero.
 */
export class EncounterProsodyReading {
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
        public readonly pace: ProsodyTrack,
        public readonly intensity: ProsodyTrack,
        public readonly durationMs: number,
    ) {}

    public getSpokenMinutes(): number {
        return Math.floor(this.spokenMs / EncounterProsodyReading.MILLISECONDS_PER_MINUTE);
    }

    public getValueOf(kind: ProsodyMeasureKind): number | null {
        return this.values.get(kind) ?? null;
    }
}
