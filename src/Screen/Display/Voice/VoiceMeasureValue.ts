import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceAspect } from './VoiceAspect';

/** One measure of the encounter as measured, with no comparison: shown even before the habit exists. */
export class VoiceMeasureValue {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly aspect: VoiceAspect,
        public readonly value: number,
    ) {}
}
