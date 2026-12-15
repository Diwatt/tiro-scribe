import type { ProsodyMeasureKind } from '../../Measure/Value/ProsodyMeasureKind';
import type { ProsodyTrack } from '../../Measure/Value/ProsodyTrack';
import type { RejectedMeasure } from '../../Measure/Value/RejectedMeasure';
import type { ResponseDelaySummary } from '../../Measure/Value/ResponseDelaySummary';

/**
 * EncounterProsodyFacts - what one encounter yields before the habit
 * comparison: measure values, rejected samples, speech facts and curves.
 * Missing samples leave a measure absent, never a zero.
 */
export class EncounterProsodyFacts {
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
    ) {}

    public getSpokenMinutes(): number {
        return Math.floor(this.spokenMs / EncounterProsodyFacts.MILLISECONDS_PER_MINUTE);
    }

    public getValueOf(kind: ProsodyMeasureKind): number | null {
        return this.values.get(kind) ?? null;
    }
}
