import { SynthesisPhase } from '../../Value/SynthesisPhase';
import type { ObstacleKind } from './ObstacleKind';

/** One sentence in place of the synthesis; the search itself is never affected. */
export class UnavailableView {
    public readonly kind = SynthesisPhase.Unavailable;

    public constructor(
        public readonly obstacle: ObstacleKind,
        public readonly sentence: string,
        public readonly actionLabel: string | null = null,
    ) {}
}
