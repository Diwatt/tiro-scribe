import type { TranslationFunctions } from '@/Localization';
import { ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';
import { DecimalLabel, VoiceAspect, VoiceComparabilityIssue, VoiceGapLevel } from '@/Screen/Display';

type Wording = (LL: TranslationFunctions) => string;

/** Everyday words, units and number formats of the Voice tab, per measure, aspect and level. */
export class VoiceWording {
    private static readonly FRACTION_DIGITS: Readonly<Record<ProsodyMeasureKind, number>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: 1,
        [ProsodyMeasureKind.ArticulationRate]: 1,
        [ProsodyMeasureKind.VoicePeriodicity]: 1,
        [ProsodyMeasureKind.IntensityVariability]: 1,
        [ProsodyMeasureKind.LongPauses]: 1,
        [ProsodyMeasureKind.MedianPauseDuration]: 1,
        [ProsodyMeasureKind.MedianPitch]: 0,
        [ProsodyMeasureKind.PauseRatio]: 0,
        [ProsodyMeasureKind.PitchRangeSemitones]: 1,
        [ProsodyMeasureKind.PitchVariability]: 1,
        [ProsodyMeasureKind.RelativeIntensity]: 1,
        [ProsodyMeasureKind.ResponseDelay]: 1,
        [ProsodyMeasureKind.TalkTime]: 0,
        [ProsodyMeasureKind.TurnLength]: 0,
    };

    private static readonly UNITS: Readonly<Record<ProsodyMeasureKind, Wording>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.unitSyllablesPerSecond(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.IntensityVariability]: (LL) => LL.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.unitPerMinute(),
        [ProsodyMeasureKind.MedianPauseDuration]: (LL) => LL.voiceTab.unitSeconds(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.unitHertz(),
        [ProsodyMeasureKind.PauseRatio]: (LL) => LL.voiceTab.unitPercent(),
        [ProsodyMeasureKind.PitchRangeSemitones]: (LL) => LL.voiceTab.unitSemitones(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.unitSemitones(),
        [ProsodyMeasureKind.RelativeIntensity]: (LL) => LL.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.ResponseDelay]: (LL) => LL.voiceTab.unitSeconds(),
        [ProsodyMeasureKind.TalkTime]: (LL) => LL.voiceTab.unitPercent(),
        [ProsodyMeasureKind.TurnLength]: (LL) => LL.voiceTab.unitSeconds(),
    };

    private static readonly TITLES_UP: Readonly<Record<ProsodyMeasureKind, Wording>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.titleHighFrequencyEnergyRatioUp(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.titleArticulationRateUp(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.titleVoicePeriodicityUp(),
        [ProsodyMeasureKind.IntensityVariability]: (LL) => LL.voiceTab.titleIntensityVariabilityUp(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.titleLongPausesUp(),
        [ProsodyMeasureKind.MedianPauseDuration]: (LL) => LL.voiceTab.titleMedianPauseDurationUp(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.titleMedianPitchUp(),
        [ProsodyMeasureKind.PauseRatio]: (LL) => LL.voiceTab.titlePauseRatioUp(),
        [ProsodyMeasureKind.PitchRangeSemitones]: (LL) => LL.voiceTab.titlePitchRangeUp(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.titlePitchVariabilityUp(),
        [ProsodyMeasureKind.RelativeIntensity]: (LL) => LL.voiceTab.titleRelativeIntensityUp(),
        [ProsodyMeasureKind.ResponseDelay]: (LL) => LL.voiceTab.titleResponseDelayUp(),
        [ProsodyMeasureKind.TalkTime]: (LL) => LL.voiceTab.titleTalkTimeUp(),
        [ProsodyMeasureKind.TurnLength]: (LL) => LL.voiceTab.titleTurnLengthUp(),
    };

    private static readonly TITLES_DOWN: Readonly<Record<ProsodyMeasureKind, Wording>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.titleHighFrequencyEnergyRatioDown(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.titleArticulationRateDown(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.titleVoicePeriodicityDown(),
        [ProsodyMeasureKind.IntensityVariability]: (LL) => LL.voiceTab.titleIntensityVariabilityDown(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.titleLongPausesDown(),
        [ProsodyMeasureKind.MedianPauseDuration]: (LL) => LL.voiceTab.titleMedianPauseDurationDown(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.titleMedianPitchDown(),
        [ProsodyMeasureKind.PauseRatio]: (LL) => LL.voiceTab.titlePauseRatioDown(),
        [ProsodyMeasureKind.PitchRangeSemitones]: (LL) => LL.voiceTab.titlePitchRangeDown(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.titlePitchVariabilityDown(),
        [ProsodyMeasureKind.RelativeIntensity]: (LL) => LL.voiceTab.titleRelativeIntensityDown(),
        [ProsodyMeasureKind.ResponseDelay]: (LL) => LL.voiceTab.titleResponseDelayDown(),
        [ProsodyMeasureKind.TalkTime]: (LL) => LL.voiceTab.titleTalkTimeDown(),
        [ProsodyMeasureKind.TurnLength]: (LL) => LL.voiceTab.titleTurnLengthDown(),
    };

    private static readonly DEFINITIONS: Readonly<Record<ProsodyMeasureKind, Wording>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.definitionHighFrequencyEnergyRatio(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.definitionArticulationRate(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.definitionVoicePeriodicity(),
        [ProsodyMeasureKind.IntensityVariability]: (LL) => LL.voiceTab.definitionIntensityVariability(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.definitionLongPauses(),
        [ProsodyMeasureKind.MedianPauseDuration]: (LL) => LL.voiceTab.definitionMedianPauseDuration(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.definitionMedianPitch(),
        [ProsodyMeasureKind.PauseRatio]: (LL) => LL.voiceTab.definitionPauseRatio(),
        [ProsodyMeasureKind.PitchRangeSemitones]: (LL) => LL.voiceTab.definitionPitchRange(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.definitionPitchVariability(),
        [ProsodyMeasureKind.RelativeIntensity]: (LL) => LL.voiceTab.definitionRelativeIntensity(),
        [ProsodyMeasureKind.ResponseDelay]: (LL) => LL.voiceTab.definitionResponseDelay(),
        [ProsodyMeasureKind.TalkTime]: (LL) => LL.voiceTab.definitionTalkTime(),
        [ProsodyMeasureKind.TurnLength]: (LL) => LL.voiceTab.definitionTurnLength(),
    };

    private static readonly NAMES: Readonly<Record<ProsodyMeasureKind, Wording>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.nameHighFrequencyEnergyRatio(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.nameArticulationRate(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.nameVoicePeriodicity(),
        [ProsodyMeasureKind.IntensityVariability]: (LL) => LL.voiceTab.nameIntensityVariability(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.nameLongPauses(),
        [ProsodyMeasureKind.MedianPauseDuration]: (LL) => LL.voiceTab.nameMedianPauseDuration(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.nameMedianPitch(),
        [ProsodyMeasureKind.PauseRatio]: (LL) => LL.voiceTab.namePauseRatio(),
        [ProsodyMeasureKind.PitchRangeSemitones]: (LL) => LL.voiceTab.namePitchRange(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.namePitchVariability(),
        [ProsodyMeasureKind.RelativeIntensity]: (LL) => LL.voiceTab.nameRelativeIntensity(),
        [ProsodyMeasureKind.ResponseDelay]: (LL) => LL.voiceTab.nameResponseDelay(),
        [ProsodyMeasureKind.TalkTime]: (LL) => LL.voiceTab.nameTalkTime(),
        [ProsodyMeasureKind.TurnLength]: (LL) => LL.voiceTab.nameTurnLength(),
    };

    private static readonly ASPECTS: Readonly<Record<VoiceAspect, Wording>> = {
        [VoiceAspect.Exchange]: (LL) => LL.voiceTab.aspectExchange(),
        [VoiceAspect.Pace]: (LL) => LL.voiceTab.aspectPace(),
        [VoiceAspect.Pauses]: (LL) => LL.voiceTab.aspectPauses(),
        [VoiceAspect.Pitch]: (LL) => LL.voiceTab.aspectPitch(),
        [VoiceAspect.Volume]: (LL) => LL.voiceTab.aspectVolume(),
    };

    private static readonly LEVELS: Readonly<Record<VoiceGapLevel, Wording>> = {
        [VoiceGapLevel.Slight]: (LL) => LL.voiceTab.levelSlight(),
        [VoiceGapLevel.Clear]: (LL) => LL.voiceTab.levelClear(),
        [VoiceGapLevel.Strong]: (LL) => LL.voiceTab.levelStrong(),
    };

    private static readonly ISSUES: Readonly<Record<VoiceComparabilityIssue, Wording>> = {
        [VoiceComparabilityIssue.NoisyRoom]: (LL) => LL.voiceTab.issueNoisyRoom(),
        [VoiceComparabilityIssue.NotEnoughSpeech]: (LL) => LL.voiceTab.issueNotEnoughSpeech(),
        [VoiceComparabilityIssue.OtherDevice]: (LL) => LL.voiceTab.issueOtherDevice(),
    };

    public static formatValue(kind: ProsodyMeasureKind, value: number, locale: string): string {
        return DecimalLabel.format(value, locale, VoiceWording.FRACTION_DIGITS[kind]);
    }

    public static getAspectName(LL: TranslationFunctions, aspect: VoiceAspect): string {
        return VoiceWording.ASPECTS[aspect](LL);
    }

    public static getDefinition(LL: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceWording.DEFINITIONS[kind](LL);
    }

    public static getIssue(LL: TranslationFunctions, issue: VoiceComparabilityIssue): string {
        return VoiceWording.ISSUES[issue](LL);
    }

    public static getLevelName(LL: TranslationFunctions, level: VoiceGapLevel): string {
        return VoiceWording.LEVELS[level](LL);
    }

    public static getMeasureName(LL: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceWording.NAMES[kind](LL);
    }

    public static getSince(LL: TranslationFunctions, nbEncounters: number): string {
        return nbEncounters > 1 ? LL.voiceTab.sinceMany({ count: nbEncounters }) : LL.voiceTab.sinceOne();
    }

    public static getTitle(LL: TranslationFunctions, kind: ProsodyMeasureKind, direction: ShiftDirection): string {
        const titles = direction === ShiftDirection.Up ? VoiceWording.TITLES_UP : VoiceWording.TITLES_DOWN;

        return titles[kind](LL);
    }

    public static getUnit(LL: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceWording.UNITS[kind](LL);
    }
}
