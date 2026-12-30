import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceAspect } from './VoiceAspect';
import type { VoiceChange } from './VoiceChange';
import type { VoiceMeasureValue } from './VoiceMeasureValue';
import type { VoiceRegistryDistribution } from '@/Pipeline';
import type { VoiceSessionCurves } from './VoiceSessionCurves';
import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';

/** The encounter against the patient's habit: what changes (strongest first) and what stays usual. */
export class ComparedVoiceView {
    public readonly verdict = VoiceComparisonVerdict.Compared;

    public constructor(
        public readonly changes: readonly VoiceChange[],
        public readonly usualAspects: readonly VoiceAspect[],
        public readonly nbHabitEncounters: number,
        public readonly spokenMinutes: number,
        public readonly nbExcludedTurns: number,
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly curves: VoiceSessionCurves,
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
    ) {}

    public findChange(kind: ProsodyMeasureKind): VoiceChange | null {
        return this.changes.find((change) => change.kind === kind) ?? null;
    }

    public hasChanges(): boolean {
        return this.changes.length > 0;
    }
}
