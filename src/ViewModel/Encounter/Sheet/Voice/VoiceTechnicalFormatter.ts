import type { TranslationFunctions } from '@/Localization';
import { DecimalLabel } from '@/Localization';
import type { EncounterProsodyComparison } from '@/Pipeline';
import type { VoiceChange } from './Value/VoiceChange';
import { VoiceTechnicalRow } from './Value/VoiceTechnicalRow';
import { VoiceFormatter } from './VoiceFormatter';

/** VoiceTechnicalFormatter - the exact figures behind one change, the rows of the folded technical card. */
export class VoiceTechnicalFormatter {
    public static getRows(
        Ll: TranslationFunctions,
        locale: string,
        change: VoiceChange,
        report: EncounterProsodyComparison,
    ): readonly VoiceTechnicalRow[] {
        const voiceTab = Ll.voiceTab;
        const unit = VoiceFormatter.getUnit(Ll, change.kind);

        return [
            new VoiceTechnicalRow(
                voiceTab.technicalValue(),
                `${VoiceFormatter.formatValue(change.kind, change.shift.value, locale)} ${unit}`,
            ),
            new VoiceTechnicalRow(
                voiceTab.technicalHabit(),
                voiceTab.range({
                    low: VoiceFormatter.formatValue(change.kind, change.habit.low, locale),
                    high: VoiceFormatter.formatValue(change.kind, change.habit.high, locale),
                    unit,
                }),
            ),
            new VoiceTechnicalRow(
                voiceTab.technicalGap(),
                voiceTab.technicalGapValue({
                    amount: DecimalLabel.format(Math.abs(change.shift.robustZScore), locale, 1),
                }),
            ),
            new VoiceTechnicalRow(
                voiceTab.technicalReference(),
                String(report.status.nbComparableEncounters),
            ),
            new VoiceTechnicalRow(
                voiceTab.technicalSpoken(),
                voiceTab.minutes({ minutes: report.status.spokenMinutes }),
            ),
            new VoiceTechnicalRow(voiceTab.technicalExcluded(), String(report.nbExcludedTurns)),
        ];
    }
}
