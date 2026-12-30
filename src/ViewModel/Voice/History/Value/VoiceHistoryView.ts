import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceHistoryMeasureView } from './VoiceHistoryMeasureView';

/** The "voice over time" screen model: the patient heading, the headline
 * card, the measure series and the habit wording shared by the screen and its stories. */
export class VoiceHistoryView {
    public constructor(
        public readonly title: string,
        public readonly subtitle: string,
        public readonly headlineContext: string,
        public readonly headline: string,
        public readonly headlineDetail: string,
        public readonly measures: readonly VoiceHistoryMeasureView[],
        public readonly hasHabit: boolean,
        public readonly missingHabitLabel: string | null,
        public readonly bandNote: string,
    ) {}

    public getActiveMeasure(selectedKind: ProsodyMeasureKind): VoiceHistoryMeasureView | null {
        return this.getMeasure(selectedKind) ?? this.measures[0] ?? null;
    }

    public getMeasure(kind: ProsodyMeasureKind): VoiceHistoryMeasureView | null {
        return this.measures.find((measure) => measure.kind === kind) ?? null;
    }

    public getNbMeasures(): number {
        return this.measures.length;
    }

    public hasSessions(): boolean {
        return this.measures.some((measure) => measure.points.length > 0);
    }
}
