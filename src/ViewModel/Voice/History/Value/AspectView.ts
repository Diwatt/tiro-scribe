import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import type { MeasureView } from './MeasureView';
import type { VoiceHistoryTone } from './VoiceHistoryTone';

/** One aspect of the voice over the encounters: its state in words, the measure its row draws and all its measures. */
export class AspectView {
    public constructor(
        public readonly aspect: VoiceAspect,
        public readonly name: string,
        public readonly status: string,
        public readonly tone: VoiceHistoryTone,
        public readonly figureLabel: string | null,
        public readonly shownMeasure: MeasureView,
        public readonly measures: readonly MeasureView[],
    ) {}

    public hasMeasure(kind: ProsodyMeasureKind): boolean {
        return this.measures.some((measure) => measure.kind === kind);
    }
}
