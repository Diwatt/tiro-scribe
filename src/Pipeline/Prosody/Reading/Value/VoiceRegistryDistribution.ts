/**
 * VoiceRegistryDistribution - one encounter's speaking time shared between
 * the observable registers, the mixed and excluded turn counts, and the
 * low-regularity badge (an overlay, never a register of its own).
 */
export class VoiceRegistryDistribution {
    public constructor(
        public readonly fluentPercent: number,
        public readonly activatedPercent: number,
        public readonly slowPercent: number,
        public readonly fragmentedPercent: number,
        public readonly mixedPercent: number,
        public readonly nbClassifiedTurns: number,
        public readonly nbMixedTurns: number,
        public readonly nbExcludedTurns: number,
        public readonly hasLowVoiceRegularity: boolean,
    ) {}
}
