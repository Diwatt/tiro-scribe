import { TiroScribeException } from '@/Exception';
import type { TranslationFunctions } from '@/Localization';
import {
    EncounterComparabilityIssue,
    ProsodyMeasureKind,
    ShiftDirection,
    VoiceRegistry,
} from '@/Pipeline';
import { DecimalLabel, VoiceAspect, VoiceGapLevel } from '@/Screen/Display';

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

    private static readonly REGISTRIES: Readonly<Record<VoiceRegistry, Wording>> = {
        [VoiceRegistry.Activated]: (LL) => LL.voiceTab.registryActivated(),
        [VoiceRegistry.Fragmented]: (LL) => LL.voiceTab.registryFragmented(),
        [VoiceRegistry.Mixed]: (LL) => LL.voiceTab.registryMixed(),
        [VoiceRegistry.Fluent]: (LL) => LL.voiceTab.registryFluent(),
        [VoiceRegistry.Slow]: (LL) => LL.voiceTab.registrySlow(),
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

    public static getIssue(LL: TranslationFunctions, issue: EncounterComparabilityIssue): string {
        return VoiceWording.ISSUES[issue](LL);
    }

    public static getLevelName(LL: TranslationFunctions, level: VoiceGapLevel): string {
        return VoiceWording.LEVELS[level](LL);
    }

    public static getLowVoiceRegularity(LL: TranslationFunctions): string {
        return LL.voiceTab.lowVoiceRegularity();
    }

    public static getMeasureName(LL: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceWording.getRequiredOf(VoiceWording.NAMES, kind)(LL);
    }

    public static getRegistriesTitle(LL: TranslationFunctions): string {
        return LL.voiceTab.registriesTitle();
    }

    public static getRegistryName(LL: TranslationFunctions, registry: VoiceRegistry): string {
        return VoiceWording.REGISTRIES[registry](LL);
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
}
