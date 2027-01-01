import type { ProsodyMeasureKind } from '@/Pipeline';
import type { BeforeAfterView } from './BeforeAfterView';

/** One measure outside every earlier value, before the habit exists: a remark to confirm, never a change. */
export class EarlierDifferenceView {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly title: string,
        public readonly figure: BeforeAfterView,
    ) {}
}
