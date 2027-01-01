import { ProsodyMeasureKind } from '@/Pipeline';
import { VoiceAspect } from './Value/VoiceAspect';

/**
 * AspectCatalog - the voice aspects a therapist reads, in reading order, and
 * the aspect each monitored measure belongs to. Context measures carry none.
 */
export class AspectCatalog {
    public static readonly ORDER: readonly VoiceAspect[] = [
        VoiceAspect.Pitch,
        VoiceAspect.Pace,
        VoiceAspect.Pauses,
        VoiceAspect.VoiceQuality,
    ];

    /** Only the habit-monitored measures read through an aspect; context measures carry none. */
    private static readonly ASPECTS: Readonly<Partial<Record<ProsodyMeasureKind, VoiceAspect>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: VoiceAspect.VoiceQuality,
        [ProsodyMeasureKind.ArticulationRate]: VoiceAspect.Pace,
        [ProsodyMeasureKind.VoicePeriodicity]: VoiceAspect.VoiceQuality,
        [ProsodyMeasureKind.LongPauses]: VoiceAspect.Pauses,
        [ProsodyMeasureKind.MedianPitch]: VoiceAspect.Pitch,
        [ProsodyMeasureKind.PitchVariability]: VoiceAspect.Pitch,
    };

    public static getAspect(kind: ProsodyMeasureKind): VoiceAspect | null {
        return AspectCatalog.ASPECTS[kind] ?? null;
    }

    /** The reading rank of an aspect; a context measure reads after them all. */
    public static getRank(aspect: VoiceAspect | null): number {
        return aspect === null ? AspectCatalog.ORDER.length : AspectCatalog.ORDER.indexOf(aspect);
    }
}
