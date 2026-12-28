import { VoiceLevelGeometry } from './VoiceLevelGeometry';

/** Two superimposed disc movements and the spring made from their target. */
export class VoiceLevelMotion {
    public static readonly FALL_OMEGA = 20;
    public static readonly FALL_ZETA = 0.9;
    public static readonly PHRASE_ATTACK_MS = 120;
    public static readonly PHRASE_RELEASE_MS = 280;
    public static readonly PHRASE_WEIGHT = 1 / 3;
    public static readonly RISE_OMEGA = 34;
    public static readonly RISE_ZETA = 0.7;
    public static readonly SYLLABLE_WEIGHT = 2 / 3;

    /** Smoothed phrase level carries a third of the amplitude, the syllable level the rest. */
    public static getCombinedRatioOf(smoothedRatio: number, instantRatio: number): number {
        const combined =
            VoiceLevelMotion.PHRASE_WEIGHT * smoothedRatio + VoiceLevelMotion.SYLLABLE_WEIGHT * instantRatio;
        if (combined <= 0) {
            return 0;
        }
        if (combined >= 1) {
            return 1;
        }

        return combined;
    }

    /** The spring config: fast with a slight overshoot rising, slow and damped falling. */
    public static getSpringConfigOf(isRising: boolean): { stiffness: number; damping: number } {
        const omega = isRising ? VoiceLevelMotion.RISE_OMEGA : VoiceLevelMotion.FALL_OMEGA;
        const zeta = isRising ? VoiceLevelMotion.RISE_ZETA : VoiceLevelMotion.FALL_ZETA;

        return { stiffness: omega * omega, damping: 2 * zeta * omega };
    }

    public static getTargetRadiusOf(ratio: number, isReducedMotion: boolean): number {
        if (isReducedMotion) {
            return VoiceLevelGeometry.REST_RADIUS;
        }

        return VoiceLevelGeometry.getRadiusOfRatio(ratio);
    }
}
