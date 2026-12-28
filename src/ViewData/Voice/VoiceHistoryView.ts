import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceHistoryMeasureFormatter } from './VoiceHistoryMeasureFormatter';

/** The "voice over time" screen model: the patient heading, the headline
 * card, the measure series and the habit wording shared by the screen and its stories. */
export class VoiceHistoryView {
    public constructor(
        public readonly title: string,
        public readonly subtitle: string,
        public readonly headlineContext: string,
        public readonly headline: string,
        public readonly headlineDetail: string,
        public readonly measures: readonly VoiceHistoryMeasureFormatter[],
        public readonly hasHabit: boolean,
        public readonly missingHabitLabel: string | null,
        public readonly bandNote: string,
    ) {}

    public getMeasureOf(kind: ProsodyMeasureKind): VoiceHistoryMeasureFormatter | null {
        return this.measures.find((measure) => measure.kind === kind) ?? null;
    }

    public getNbMeasures(): number {
        return this.measures.length;
    }
}
