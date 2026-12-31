import type { ComparisonKind } from './ComparisonKind';

/** One case of the comparison told by a single card: waiting, running, no difference or failure. */
export class ComparisonStatusView {
    public constructor(
        public readonly kind: Exclude<ComparisonKind, ComparisonKind.Result>,
        public readonly subtitle: string,
        public readonly title: string,
        public readonly body: string,
        public readonly actionLabel: string | null = null,
        public readonly isSample: boolean = false,
    ) {}
}
