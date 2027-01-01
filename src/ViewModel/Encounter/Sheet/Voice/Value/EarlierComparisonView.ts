import type { EarlierDifferenceView } from './EarlierDifferenceView';
import type { VoiceUsualAspectView } from './VoiceUsualAspectView';

/** How the encounter reads next to the earlier ones: what differs, strongest
 * first, and the aspects that look alike. */
export class EarlierComparisonView {
    public constructor(
        public readonly differences: readonly EarlierDifferenceView[],
        public readonly alikeAspects: readonly VoiceUsualAspectView[],
    ) {}
}
