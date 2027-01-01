import type { RegisterClassification } from './RegisterClassification';

/**
 * VoiceRegisterDistribution - one encounter's speaking time shared between
 * the observable registers, how its turns were classified, and the
 * low-regularity badge (an overlay, never a register of its own).
 */
export class VoiceRegisterDistribution {
    public constructor(
        public readonly fluentPercent: number,
        public readonly activatedPercent: number,
        public readonly slowPercent: number,
        public readonly fragmentedPercent: number,
        public readonly mixedPercent: number,
        public readonly classification: RegisterClassification,
        public readonly hasLowVoiceRegularity: boolean,
    ) {}
}
