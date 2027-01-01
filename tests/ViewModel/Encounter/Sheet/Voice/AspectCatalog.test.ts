import { ProsodyMeasureKind } from '@/Pipeline';
import { AspectCatalog } from '@/ViewModel/Encounter/Sheet/Voice/AspectCatalog';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';

describe('AspectCatalog', () => {
    it('reads the aspects pitch, pace, pauses, then voice quality', () => {
        expect(AspectCatalog.ORDER).toEqual([
            VoiceAspect.Pitch,
            VoiceAspect.Pace,
            VoiceAspect.Pauses,
            VoiceAspect.VoiceQuality,
        ]);
    });

    it('files each monitored measure under the aspect the therapist reads', () => {
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.ArticulationRate)).toBe(VoiceAspect.Pace);
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.LongPauses)).toBe(VoiceAspect.Pauses);
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.MedianPitch)).toBe(VoiceAspect.Pitch);
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.PitchVariability)).toBe(VoiceAspect.Pitch);
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.VoicePeriodicity)).toBe(VoiceAspect.VoiceQuality);
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.HighFrequencyEnergyRatio)).toBe(VoiceAspect.VoiceQuality);
    });

    it('gives no aspect to the context measure or to a removed measure', () => {
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.TalkTime)).toBeNull();
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.RelativeIntensity)).toBeNull();
        expect(AspectCatalog.getAspect(ProsodyMeasureKind.ResponseDelay)).toBeNull();
    });

    it('ranks an aspect in reading order and a context measure after them all', () => {
        expect(AspectCatalog.getRank(VoiceAspect.Pitch)).toBe(0);
        expect(AspectCatalog.getRank(VoiceAspect.VoiceQuality)).toBe(3);
        expect(AspectCatalog.getRank(null)).toBe(AspectCatalog.ORDER.length);
    });
});
