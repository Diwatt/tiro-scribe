import type { TranslationFunctions } from '@/Localization';
import { VoiceMeasureGroup, VoiceMeasureKind } from '@/Screen/Display';

/** Localized names and units of the fixed voice measures. */
export class VoiceMeasureWording {
    public static groupName(LL: TranslationFunctions, group: VoiceMeasureGroup): string {
        switch (group) {
            case VoiceMeasureGroup.Pitch:
                return LL.encounterScreen.groupPitch();
            case VoiceMeasureGroup.Rhythm:
                return LL.encounterScreen.groupRhythm();
            case VoiceMeasureGroup.Exchange:
                return LL.encounterScreen.groupExchange();
            case VoiceMeasureGroup.Intensity:
                return LL.encounterScreen.groupIntensity();
        }
    }

    public static measureName(LL: TranslationFunctions, kind: VoiceMeasureKind): string {
        switch (kind) {
            case VoiceMeasureKind.MedianPitch:
                return LL.encounterScreen.medianPitch();
            case VoiceMeasureKind.PitchVariability:
                return LL.encounterScreen.pitchVariability();
            case VoiceMeasureKind.Pace:
                return LL.encounterScreen.pace();
            case VoiceMeasureKind.LongPauses:
                return LL.encounterScreen.longPauses();
            case VoiceMeasureKind.ResponseDelay:
                return LL.encounterScreen.responseDelayName();
            case VoiceMeasureKind.TalkTime:
                return LL.encounterScreen.talkTime();
            case VoiceMeasureKind.TurnLength:
                return LL.encounterScreen.turnLength();
            case VoiceMeasureKind.Overlaps:
                return LL.encounterScreen.overlaps();
            case VoiceMeasureKind.IntensityVariability:
                return LL.encounterScreen.intensityVariability();
        }
    }

    public static unit(LL: TranslationFunctions, kind: VoiceMeasureKind): string {
        switch (kind) {
            case VoiceMeasureKind.MedianPitch:
                return LL.encounterScreen.unitHertz();
            case VoiceMeasureKind.PitchVariability:
                return LL.encounterScreen.unitSemitones();
            case VoiceMeasureKind.Pace:
                return LL.encounterScreen.unitWordsPerMinute();
            case VoiceMeasureKind.LongPauses:
                return LL.encounterScreen.unitPauses();
            case VoiceMeasureKind.ResponseDelay:
                return LL.encounterScreen.unitSeconds();
            case VoiceMeasureKind.TalkTime:
                return LL.encounterScreen.unitPercent();
            case VoiceMeasureKind.TurnLength:
                return LL.encounterScreen.unitAverageSeconds();
            case VoiceMeasureKind.Overlaps:
                return LL.encounterScreen.unitTimes();
            case VoiceMeasureKind.IntensityVariability:
                return LL.encounterScreen.unitDecibels();
        }
    }
}
