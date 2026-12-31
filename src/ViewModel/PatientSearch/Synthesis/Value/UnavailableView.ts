import type { ObstacleKind } from './ObstacleKind';
import { StageKind } from './StageKind';

/** One sentence in place of the synthesis; the search itself is never affected. */
export class UnavailableView {
    public readonly kind = StageKind.Unavailable;

    public constructor(
        public readonly obstacle: ObstacleKind,
        public readonly sentence: string,
        public readonly actionLabel: string | null = null,
    ) {}
}
