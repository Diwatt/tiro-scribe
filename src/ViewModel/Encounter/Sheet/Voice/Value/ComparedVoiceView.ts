import type { ProsodyMeasureKind, VoiceRegisterDistribution } from '@/Pipeline';
import type { HabitBasis } from './HabitBasis';
import type { UnchangedAspectView } from './UnchangedAspectView';
import type { VoiceChangeView } from './VoiceChangeView';
import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';
import type { VoiceHeadline } from './VoiceHeadline';
import type { VoiceMeasureValue } from './VoiceMeasureValue';

/** The encounter against the patient's habit: what changes (strongest first), what stays usual and the opening sentence. */
export class ComparedVoiceView {
    public readonly verdict = VoiceComparisonVerdict.Compared;

    public constructor(
        public readonly changes: readonly VoiceChangeView[],
        public readonly usualAspects: readonly UnchangedAspectView[],
        public readonly headline: VoiceHeadline,
        public readonly basis: HabitBasis,
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly voiceRegisterDistribution: VoiceRegisterDistribution | null = null,
    ) {}

    public findChange(kind: ProsodyMeasureKind): VoiceChangeView | null {
        return this.changes.find((change) => change.heading.kind === kind) ?? null;
    }

    public hasChanges(): boolean {
        return this.changes.length > 0;
    }
}
