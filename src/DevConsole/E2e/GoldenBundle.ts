import type { GoldenReference } from './GoldenReference';
import type { GoldenText } from './GoldenText';
import type { HumanTruth } from './HumanTruth';

/** The three golden artifacts a scenario compares against: the common bounds
 * file shared by every platform, this platform's transcript golden and the
 * human truth of the quality guard. */
export class GoldenBundle {
    public constructor(
        public readonly reference: GoldenReference,
        public readonly textGolden: GoldenText,
        public readonly truth: HumanTruth,
    ) {}
}
