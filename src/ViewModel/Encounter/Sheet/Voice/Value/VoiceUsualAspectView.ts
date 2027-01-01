import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceAspect } from './VoiceAspect';

/** One aspect of the voice that does not stand out, named as the Voice tab shows it, with the measure that opens it. */
export class VoiceUsualAspectView {
    public constructor(
        public readonly aspect: VoiceAspect,
        public readonly label: string,
        public readonly kind: ProsodyMeasureKind,
    ) {}
}
