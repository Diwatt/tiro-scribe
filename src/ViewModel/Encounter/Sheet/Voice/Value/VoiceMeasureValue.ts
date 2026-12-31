import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceAspect } from './VoiceAspect';

/** One measure of the encounter as measured, with no comparison: shown even before the habit exists. */
export class VoiceMeasureValue {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        /** The reading aspect of the measure, or null for session context (talk time). */
        public readonly aspect: VoiceAspect | null,
        public readonly value: number,
        public readonly name: string,
        public readonly valueLabel: string,
        /** What the measure leaves out or counts, in a few words. */
        public readonly note: string | null = null,
    ) {}
}
