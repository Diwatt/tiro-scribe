import { TiroScribeException } from '@/Exception';
import type { TranslationFunctions } from '@/Localization';
import { EncounterComparabilityIssue, ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';
import { DecimalLabel } from '@/Localization';
import type { MeasureComparison } from '@/ViewModel/Voice/History/Value/MeasureComparison';
import { VoiceAspect } from './Value/VoiceAspect';
import type { VoiceChange } from './Value/VoiceChange';
import { VoiceGapLevel } from './Value/VoiceGapLevel';
import { VoiceHeadline } from './Value/VoiceHeadline';

type Wording = (Ll: TranslationFunctions) => string;

/** Everyday words, units and number formats of the Voice tab, per exposed measure, aspect and level. */
export class VoiceFormatter {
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
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.unitSyllablesPerSecond(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.unitPerMinute(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.unitHertz(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.unitSemitones(),
        [ProsodyMeasureKind.TalkTime]: (Ll) => Ll.voiceTab.unitPercent(),
    };

    private static readonly HEADLINES_UP: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.headlineHighFrequencyEnergyRatioUp(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.headlineArticulationRateUp(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.headlineVoicePeriodicityUp(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.headlineLongPausesUp(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.headlineMedianPitchUp(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.headlinePitchVariabilityUp(),
    };

    private static readonly HEADLINES_DOWN: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.headlineHighFrequencyEnergyRatioDown(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.headlineArticulationRateDown(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.headlineVoicePeriodicityDown(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.headlineLongPausesDown(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.headlineMedianPitchDown(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.headlinePitchVariabilityDown(),
    };

    private static readonly TITLES_UP: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.titleHighFrequencyEnergyRatioUp(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.titleArticulationRateUp(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.titleVoicePeriodicityUp(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.titleLongPausesUp(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.titleMedianPitchUp(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.titlePitchVariabilityUp(),
    };

    private static readonly TITLES_DOWN: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.titleHighFrequencyEnergyRatioDown(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.titleArticulationRateDown(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.titleVoicePeriodicityDown(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.titleLongPausesDown(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.titleMedianPitchDown(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.titlePitchVariabilityDown(),
    };

    private static readonly DEFINITIONS: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.definitionHighFrequencyEnergyRatio(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.definitionArticulationRate(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.definitionVoicePeriodicity(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.definitionLongPauses(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.definitionMedianPitch(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.definitionPitchVariability(),
    };

    private static readonly NAMES: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.nameHighFrequencyEnergyRatio(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.nameArticulationRate(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.nameVoicePeriodicity(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.nameLongPauses(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.nameMedianPitch(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.namePitchVariability(),
        [ProsodyMeasureKind.TalkTime]: (Ll) => Ll.voiceTab.nameTalkTime(),
    };

    private static readonly NOTES: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.noteArticulationRate(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.noteLongPauses(),
    };

    private static readonly ASPECTS: Readonly<Record<VoiceAspect, Wording>> = {
        [VoiceAspect.Pace]: (Ll) => Ll.voiceTab.aspectPace(),
        [VoiceAspect.Pauses]: (Ll) => Ll.voiceTab.aspectPauses(),
        [VoiceAspect.Pitch]: (Ll) => Ll.voiceTab.aspectPitch(),
        [VoiceAspect.VoiceQuality]: (Ll) => Ll.voiceTab.aspectVoiceQuality(),
    };

    private static readonly LEVELS: Readonly<Record<VoiceGapLevel, Wording>> = {
        [VoiceGapLevel.Slight]: (Ll) => Ll.voiceTab.levelSlight(),
        [VoiceGapLevel.Clear]: (Ll) => Ll.voiceTab.levelClear(),
        [VoiceGapLevel.Strong]: (Ll) => Ll.voiceTab.levelStrong(),
    };

    private static readonly ISSUES: Readonly<Record<EncounterComparabilityIssue, Wording>> = {
        [EncounterComparabilityIssue.NoisyRoom]: (Ll) => Ll.voiceTab.issueNoisyRoom(),
        [EncounterComparabilityIssue.UnmeasurableNoiseFloor]: (Ll) => Ll.voiceTab.issueUnmeasurableNoiseFloor(),
        [EncounterComparabilityIssue.NotEnoughSpeech]: (Ll) => Ll.voiceTab.issueNotEnoughSpeech(),
        [EncounterComparabilityIssue.OtherDevice]: (Ll) => Ll.voiceTab.issueOtherDevice(),
        [EncounterComparabilityIssue.OutdatedMeasures]: (Ll) => Ll.voiceTab.issueOutdatedMeasures(),
    };

    public static formatValue(kind: ProsodyMeasureKind, value: number, locale: string): string {
        return DecimalLabel.format(value, locale, VoiceFormatter.getRequired(VoiceFormatter.FRACTION_DIGITS, kind));
    }

    public static getAspectName(Ll: TranslationFunctions, aspect: VoiceAspect): string {
        return VoiceFormatter.ASPECTS[aspect](Ll);
    }

    public static getDefinition(Ll: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceFormatter.getRequired(VoiceFormatter.DEFINITIONS, kind)(Ll);
    }

    /** The smallest difference the displayed figures of a measure can show. */
    public static getDisplayStep(kind: ProsodyMeasureKind): number {
        return 10 ** -VoiceFormatter.getRequired(VoiceFormatter.FRACTION_DIGITS, kind);
    }

    /** The voice next to the earlier encounters, before any habit: one difference, two together, or the strongest plus the rest. */
    public static getEarlierHeadline(
        Ll: TranslationFunctions,
        differences: readonly MeasureComparison[],
        hasAlikeAspect: boolean,
    ): VoiceHeadline {
        const [first, second] = differences.map((difference) =>
            VoiceFormatter.getStandaloneTitle(Ll, difference.kind, difference.direction ?? ShiftDirection.Up),
        );
        if (first === undefined) {
            return new VoiceHeadline(Ll.voiceTab.earlierStableTitle(), null, true);
        }
        if (differences.length > 2) {
            return new VoiceHeadline(
                Ll.voiceTab.headlineOne({ first }),
                Ll.voiceTab.earlierMoreMany({ count: differences.length - 1 }),
                false,
            );
        }

        return new VoiceHeadline(
            second === undefined
                ? Ll.voiceTab.headlineOne({ first })
                : Ll.voiceTab.headlineTwo({ first, second: VoiceFormatter.lowerFirst(second) }),
            hasAlikeAspect ? Ll.voiceTab.earlierRest() : null,
            false,
        );
    }

    /** The opening of the Voice tab: stable with its body, one change, two named together, or the strongest plus the rest. */
    public static getHeadline(Ll: TranslationFunctions, changes: readonly VoiceChange[]): VoiceHeadline {
        const [strongest, second] = changes;
        if (strongest === undefined) {
            return new VoiceHeadline(Ll.voiceTab.stableTitle(), Ll.voiceTab.stableBody(), true);
        }
        const title = VoiceFormatter.getTitle(Ll, strongest.kind, strongest.shift.direction);
        if (second === undefined) {
            return new VoiceHeadline(title, null, false);
        }
        if (changes.length > 2) {
            return new VoiceHeadline(title, Ll.voiceTab.headlineMoreMany({ count: changes.length - 1 }), false);
        }
        const firstClause = VoiceFormatter.getStandaloneTitle(Ll, strongest.kind, strongest.shift.direction);
        const secondClause = VoiceFormatter.getStandaloneTitle(Ll, second.kind, second.shift.direction);

        return new VoiceHeadline(
            Ll.voiceTab.headlineTwo({ first: firstClause, second: VoiceFormatter.lowerFirst(secondClause) }),
            null,
            false,
        );
    }

    public static getIssue(Ll: TranslationFunctions, issue: EncounterComparabilityIssue): string {
        return VoiceFormatter.ISSUES[issue](Ll);
    }

    public static getLevelName(Ll: TranslationFunctions, level: VoiceGapLevel): string {
        return VoiceFormatter.LEVELS[level](Ll);
    }

    public static getMeasureName(Ll: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceFormatter.getRequired(VoiceFormatter.NAMES, kind)(Ll);
    }

    public static getMeasureNote(Ll: TranslationFunctions, kind: ProsodyMeasureKind): string | null {
        return VoiceFormatter.NOTES[kind]?.(Ll) ?? null;
    }

    public static getRecentSince(Ll: TranslationFunctions, nbEncounters: number): string {
        return nbEncounters > 1 ? Ll.voiceTab.recentSinceMany({ count: nbEncounters }) : Ll.voiceTab.recentSinceOne();
    }

    public static getSince(Ll: TranslationFunctions, nbEncounters: number): string {
        return nbEncounters > 1 ? Ll.voiceTab.sinceMany({ count: nbEncounters }) : Ll.voiceTab.sinceOne();
    }

    /** The title as it reads inside a sentence. */
    public static getStandaloneTitle(
        Ll: TranslationFunctions,
        kind: ProsodyMeasureKind,
        direction: ShiftDirection,
    ): string {
        const headlines = direction === ShiftDirection.Up ? VoiceFormatter.HEADLINES_UP : VoiceFormatter.HEADLINES_DOWN;

        return VoiceFormatter.getRequired(headlines, kind)(Ll);
    }

    public static getTitle(Ll: TranslationFunctions, kind: ProsodyMeasureKind, direction: ShiftDirection): string {
        const titles = direction === ShiftDirection.Up ? VoiceFormatter.TITLES_UP : VoiceFormatter.TITLES_DOWN;

        return VoiceFormatter.getRequired(titles, kind)(Ll);
    }

    public static getUnit(Ll: TranslationFunctions, kind: ProsodyMeasureKind): string {
        return VoiceFormatter.getRequired(VoiceFormatter.UNITS, kind)(Ll);
    }

    /** The value with its unit, as the cards and the history rows read it. */
    public static getValueLabel(
        Ll: TranslationFunctions,
        kind: ProsodyMeasureKind,
        value: number,
        locale: string,
    ): string {
        return `${VoiceFormatter.formatValue(kind, value, locale)} ${VoiceFormatter.getUnit(Ll, kind)}`;
    }

    public static lowerFirst(text: string): string {
        return text.length === 0 ? text : text.charAt(0).toLowerCase() + text.slice(1);
    }

    /** The value as its figure shows it. */
    public static roundValue(kind: ProsodyMeasureKind, value: number): number {
        return Number(value.toFixed(VoiceFormatter.getRequired(VoiceFormatter.FRACTION_DIGITS, kind)));
    }

    private static getRequired<TEntry>(
        record: Readonly<Partial<Record<ProsodyMeasureKind, TEntry>>>,
        kind: ProsodyMeasureKind,
    ): TEntry {
        const entry = record[kind];
        if (entry === undefined) {
            throw new TiroScribeException(`No Voice tab wording for measure '${kind}'`, 'VOICE_WORDING_MISSING');
        }

        return entry;
    }
}
