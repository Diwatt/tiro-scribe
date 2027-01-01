import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import type { VoiceHeadline } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline';
import type { AspectView } from './AspectView';
import type { HabitProgressView } from './HabitProgressView';
import type { MeasureView } from './MeasureView';
import type { PatientHeadingView } from './PatientHeadingView';
import type { TimelineView } from './TimelineView';

/** The "voice over time" screen model: the patient heading, the headline
 * card, the encounter timeline and one row per aspect of the voice. */
export class VoiceHistoryView {
    public constructor(
        public readonly heading: PatientHeadingView,
        public readonly headline: VoiceHeadline,
        /** Null once the habit exists, or when the read encounter is set aside. */
        public readonly progress: HabitProgressView | null,
        public readonly timeline: TimelineView,
        public readonly aspects: readonly AspectView[],
        public readonly footnote: string | null,
    ) {}

    public findAspect(aspect: VoiceAspect): AspectView | null {
        return this.aspects.find((candidate) => candidate.aspect === aspect) ?? null;
    }

    public findAspectByMeasure(kind: ProsodyMeasureKind): AspectView | null {
        return this.aspects.find((candidate) => candidate.hasMeasure(kind)) ?? null;
    }

    public getMeasure(kind: ProsodyMeasureKind): MeasureView | null {
        return this.findAspectByMeasure(kind)?.measures.find((measure) => measure.kind === kind) ?? null;
    }

    public hasSessions(): boolean {
        return this.timeline.dots.length > 0;
    }
}
