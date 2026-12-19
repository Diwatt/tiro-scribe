import type { RatioChangeReason } from './RatioChangeReason';

/** RatioChange - one AIMD move of the cooldown ratio and its cause: the telemetry
 * throttle_adjust event and the ratio adjuster tests read it. */
export class RatioChange {
    public constructor(
        public readonly fromRatio: number,
        public readonly toRatio: number,
        public readonly reason: RatioChangeReason,
    ) {}
}
