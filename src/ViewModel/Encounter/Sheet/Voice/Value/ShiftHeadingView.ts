import type { ProsodyMeasureKind } from '@/Pipeline';

/** The heading of one change: its measure, the sentence naming the shift and
 * how many encounters the habit rests on. */
export class ShiftHeadingView {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly title: string,
        public readonly since: string,
    ) {}
}
