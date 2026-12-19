import type { PaceDecision } from './PaceDecision';
import type { StrainLatch } from './StrainLatch';

/**
 * Ruling - the policy's decision next to the strain latch the reading left
 * and whether the cooldown debt is waived: a Now demand waives it whatever the
 * decision. The next reading continues from the same hysteresis state.
 */
export class Ruling {
    public constructor(
        public readonly decision: PaceDecision,
        public readonly strainLatch: StrainLatch,
        public readonly isCooldownWaived: boolean = false,
    ) {}
}
