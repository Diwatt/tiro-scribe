import { TiroScribeException } from '@/Exception';
import type { TranslationFunctions } from '@/Localization';
import { EncounterComparabilityIssue, ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';
import { DecimalLabel, VoiceAspect, type VoiceChange, VoiceGapLevel, VoiceHeadline } from '@/Screen/Display';

type Wording = (LL: TranslationFunctions) => string;

/** Everyday words, units and number formats of the Voice tab, per exposed measure, aspect and level. */
export class VoiceWording {
    private static readonly FRACTION_DIGITS: Readonly<Partial<Record<ProsodyMeasureKind, number>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: 1,
        [ProsodyMeasureKind.ArticulationRate]: 1,
        [ProsodyMeasureKind.VoicePeriodicity]: 1,
        [ProsodyMeasureKind.LongPauses]: 1,
        [ProsodyMeasureKind.MedianPitch]: 0,
        [ProsodyMeasureKind.PitchVariability]: 1,
        [ProsodyMeasureKind.TalkTime]: 0,
    };

    private static readonly UNITS: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.unitSyllablesPerSecond(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.unitPerMinute(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.unitHertz(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.unitSemitones(),
        [ProsodyMeasureKind.TalkTime]: (LL) => LL.voiceTab.unitPercent(),
    };

    private static readonly HEADLINES_UP: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.headlineHighFrequencyEnergyRatioUp(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.headlineArticulationRateUp(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.headlineVoicePeriodicityUp(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.headlineLongPausesUp(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.headlineMedianPitchUp(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.headlinePitchVariabilityUp(),
    };

    private static readonly HEADLINES_DOWN: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.headlineHighFrequencyEnergyRatioDown(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.headlineArticulationRateDown(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.headlineVoicePeriodicityDown(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.headlineLongPausesDown(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.headlineMedianPitchDown(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.headlinePitchVariabilityDown(),
    };

    private static readonly TITLES_UP: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.titleHighFrequencyEnergyRatioUp(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.titleArticulationRateUp(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.titleVoicePeriodicityUp(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.titleLongPausesUp(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.titleMedianPitchUp(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.titlePitchVariabilityUp(),
    };

    private static readonly TITLES_DOWN: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.titleHighFrequencyEnergyRatioDown(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.titleArticulationRateDown(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.titleVoicePeriodicityDown(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.titleLongPausesDown(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.titleMedianPitchDown(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.titlePitchVariabilityDown(),
    };

    private static readonly DEFINITIONS: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.definitionHighFrequencyEnergyRatio(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.definitionArticulationRate(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.definitionVoicePeriodicity(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.definitionLongPauses(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.definitionMedianPitch(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.definitionPitchVariability(),
    };

    private static readonly NAMES: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (LL) => LL.voiceTab.nameHighFrequencyEnergyRatio(),
        [ProsodyMeasureKind.ArticulationRate]: (LL) => LL.voiceTab.nameArticulationRate(),
        [ProsodyMeasureKind.VoicePeriodicity]: (LL) => LL.voiceTab.nameVoicePeriodicity(),
        [ProsodyMeasureKind.LongPauses]: (LL) => LL.voiceTab.nameLongPauses(),
        [ProsodyMeasureKind.MedianPitch]: (LL) => LL.voiceTab.nameMedianPitch(),
        [ProsodyMeasureKind.PitchVariability]: (LL) => LL.voiceTab.namePitchVariability(),
        [ProsodyMeasureKind.TalkTime]: (LL) => LL.voiceTab.nameTalkTime(),
    };

    private static readonly ASPECTS: Readonly<Record<VoiceAspect, Wording>> = {
        [VoiceAspect.Pace]: (LL) => LL.voiceTab.aspectPace(),
        [VoiceAspect.Pauses]: (LL) => LL.voiceTab.aspectPauses(),
        [VoiceAspect.Pitch]: (LL) => LL.voiceTab.aspectPitch(),
        [VoiceAspect.VoiceQuality]: (LL) => LL.voiceTab.aspectVoiceQuality(),
    };

    private static readonly LEVELS: Readonly<Record<VoiceGapLevel, Wording>> = {
        [VoiceGapLevel.Slight]: (LL) => LL.voiceTab.levelSlight(),
        [VoiceGapLevel.Clear]: (LL) => LL.voiceTab.levelClear(),
        [VoiceGapLevel.Strong]: (LL) => LL.voiceTab.levelStrong(),
    };

    private static readonly ISSUES: Readonly<Record<EncounterComparabilityIssue, Wording>> = {
        [EncounterComparabilityIssue.NoisyRoom]: (LL) => LL.voiceTab.issueNoisyRoom(),
        [EncounterComparabilityIssue.UnmeasurableNoiseFloor]: (LL) => LL.voiceTab.issueUnmeasurableNoiseFloor(),
        [EncounterComparabilityIssue.NotEnoughSpeech]: (LL) => LL.voiceTab.issueNotEnoughSpeech(),
        [EncounterComparabilityIssue.OtherDevice]: (LL) => LL.voiceTab.issueOtherDevice(),
        [EncounterComparabilityIssue.OutdatedMeasures]: (LL) => LL.voiceTab.issueOutdatedMeasures(),
    };

    public static formatValue(kind: ProsodyMeasureKind, value: number, locale: string): string {
        return DecimalLabel.format(value, locale, VoiceWording.getRequiredOf(VoiceWording.FRACTION_DIGITS, kind));
    }

    public static getAspectName(LL: TranslationFunctions, aspect: VoiceAspect): string {
        return VoiceWording.ASPECTS[aspect](LL);
    }

    public static getDefinition(LL: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceWording.getRequiredOf(VoiceWording.DEFINITIONS, kind)(LL);
    }

    /** The opening of the Voice tab: stable with its body, one change, two named together, or the strongest plus the rest. */
    public static getHeadlineOf(LL: TranslationFunctions, changes: readonly VoiceChange[]): VoiceHeadline {
        const [strongest, second] = changes;
        if (strongest === undefined) {
            return new VoiceHeadline(LL.voiceTab.stableTitle(), LL.voiceTab.stableBody(), true);
        }
        const title = VoiceWording.getTitle(LL, strongest.kind, strongest.direction);
        if (second === undefined) {
            return new VoiceHeadline(title, null, false);
        }
        if (changes.length > 2) {
            return new VoiceHeadline(title, LL.voiceTab.headlineMoreMany({ count: changes.length - 1 }), false);
        }
        const firstClause = VoiceWording.getStandaloneTitle(LL, strongest.kind, strongest.direction);
        const secondClause = VoiceWording.getStandaloneTitle(LL, second.kind, second.direction);

        return new VoiceHeadline(
            LL.voiceTab.headlineTwo({ first: firstClause, second: VoiceWording.lowerFirst(secondClause) }),
            null,
            false,
        );
    }

    public static getIssue(LL: TranslationFunctions, issue: EncounterComparabilityIssue): string {
        return VoiceWording.ISSUES[issue](LL);
    }

    public static getLevelName(LL: TranslationFunctions, level: VoiceGapLevel): string {
        return VoiceWording.LEVELS[level](LL);
    }

    public static getMeasureName(LL: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceWording.getRequiredOf(VoiceWording.NAMES, kind)(LL);
    }

    public static getSince(LL: TranslationFunctions, nbEncounters: number): string {
        return nbEncounters > 1 ? LL.voiceTab.sinceMany({ count: nbEncounters }) : LL.voiceTab.sinceOne();
    }

    public static getTitle(LL: TranslationFunctions, kind: ProsodyMeasureKind, direction: ShiftDirection): string {
        const titles = direction === ShiftDirection.Up ? VoiceWording.TITLES_UP : VoiceWording.TITLES_DOWN;

        return VoiceWording.getRequiredOf(titles, kind)(LL);
    }

    public static getUnit(LL: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceWording.getRequiredOf(VoiceWording.UNITS, kind)(LL);
    }

    private static getRequiredOf<TEntry>(record: Readonly<Partial<Record<ProsodyMeasureKind, TEntry>>>, kind: ProsodyMeasureKind): TEntry {
        const entry = record[kind];
        if (entry === undefined) {
            throw new TiroScribeException(`No Voice tab wording for measure '${kind}'`, 'VOICE_WORDING_MISSING');
        }

        return entry;
    }

    private static getStandaloneTitle(LL: TranslationFunctions, kind: ProsodyMeasureKind, direction: ShiftDirection): string {
        const headlines = direction === ShiftDirection.Up ? VoiceWording.HEADLINES_UP : VoiceWording.HEADLINES_DOWN;

        return VoiceWording.getRequiredOf(headlines, kind)(LL);
    }

    private static lowerFirst(text: string): string {
        return text.length === 0 ? text : text.charAt(0).toLowerCase() + text.slice(1);
    }
}
