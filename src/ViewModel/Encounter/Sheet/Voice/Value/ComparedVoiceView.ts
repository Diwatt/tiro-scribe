import type { ProsodyMeasureKind, VoiceRegistryDistribution } from '@/Pipeline';
import type { VoiceChangeView } from './VoiceChangeView';
import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';
import type { VoiceHeadline } from './VoiceHeadline';
import type { VoiceMeasureValue } from './VoiceMeasureValue';
import type { VoiceSessionCurves } from './VoiceSessionCurves';
import type { VoiceUsualAspectView } from './VoiceUsualAspectView';

/** The encounter against the patient's habit: what changes (strongest first), what stays usual and the opening sentence. */
export class ComparedVoiceView {
    public readonly verdict = VoiceComparisonVerdict.Compared;

    public constructor(
        public readonly changes: readonly VoiceChangeView[],
        public readonly usualAspects: readonly VoiceUsualAspectView[],
        public readonly headline: VoiceHeadline,
        public readonly nbHabitEncounters: number,
        public readonly spokenMinutes: number,
        public readonly nbExcludedTurns: number,
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly curves: VoiceSessionCurves,
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
    ) {}

    public findChange(kind: ProsodyMeasureKind): VoiceChangeView | null {
        return this.changes.find((change) => change.kind === kind) ?? null;
    }

    public hasChanges(): boolean {
        return this.changes.length > 0;
    }
}
