import type { TranslationFunctions } from '@/Localization';
import { VoiceMeasureGroup, VoiceMeasureKind } from '@/Screen/Display';

/** Localized names and units of the fixed voice measures. */
export class VoiceMeasureWording {
    public static groupName(LL: TranslationFunctions, group: VoiceMeasureGroup): string {
        switch (group) {
            case VoiceMeasureGroup.Pitch:
                return LL.encounterDetail.groupPitch();
            case VoiceMeasureGroup.Rhythm:
                return LL.encounterDetail.groupRhythm();
            case VoiceMeasureGroup.Exchange:
                return LL.encounterDetail.groupExchange();
            case VoiceMeasureGroup.Intensity:
                return LL.encounterDetail.groupIntensity();
        }
    }

    public static measureName(LL: TranslationFunctions, kind: VoiceMeasureKind): string {
        switch (kind) {
            case VoiceMeasureKind.MedianPitch:
                return LL.encounterDetail.medianPitch();
            case VoiceMeasureKind.PitchVariability:
                return LL.encounterDetail.pitchVariability();
            case VoiceMeasureKind.Pace:
                return LL.encounterDetail.pace();
            case VoiceMeasureKind.LongPauses:
                return LL.encounterDetail.longPauses();
            case VoiceMeasureKind.ResponseDelay:
                return LL.encounterDetail.responseDelayName();
            case VoiceMeasureKind.TalkTime:
                return LL.encounterDetail.talkTime();
            case VoiceMeasureKind.TurnLength:
                return LL.encounterDetail.turnLength();
            case VoiceMeasureKind.Overlaps:
                return LL.encounterDetail.overlaps();
            case VoiceMeasureKind.IntensityVariability:
                return LL.encounterDetail.intensityVariability();
        }
    }

    public static unit(LL: TranslationFunctions, kind: VoiceMeasureKind): string {
        switch (kind) {
            case VoiceMeasureKind.MedianPitch:
                return LL.encounterDetail.unitHertz();
            case VoiceMeasureKind.PitchVariability:
                return LL.encounterDetail.unitSemitones();
            case VoiceMeasureKind.Pace:
                return LL.encounterDetail.unitWordsPerMinute();
            case VoiceMeasureKind.LongPauses:
                return LL.encounterDetail.unitPauses();
            case VoiceMeasureKind.ResponseDelay:
                return LL.encounterDetail.unitSeconds();
            case VoiceMeasureKind.TalkTime:
                return LL.encounterDetail.unitPercent();
            case VoiceMeasureKind.TurnLength:
                return LL.encounterDetail.unitAverageSeconds();
            case VoiceMeasureKind.Overlaps:
                return LL.encounterDetail.unitTimes();
            case VoiceMeasureKind.IntensityVariability:
                return LL.encounterDetail.unitDecibels();
        }
    }
}
