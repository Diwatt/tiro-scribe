import type { TranslationFunctions } from '@/Localization';
import { DecimalLabel } from '@/Localization';
import type { EncounterProsodyComparison } from '@/Pipeline';
import type { VoiceChange } from './Value/VoiceChange';
import { VoiceTechnicalValue } from './Value/VoiceTechnicalValue';
import { VoiceFormatter } from './VoiceFormatter';

/** VoiceTechnicalFormatter - the exact figures behind one change, the rows of the folded technical card. */
export class VoiceTechnicalFormatter {
    public static getRows(
        Ll: TranslationFunctions,
        locale: string,
        change: VoiceChange,
        report: EncounterProsodyComparison,
    ): readonly VoiceTechnicalValue[] {
        const voiceTab = Ll.voiceTab;
        const unit = VoiceFormatter.getUnit(Ll, change.kind);

        return [
            new VoiceTechnicalValue(
                voiceTab.technicalValue(),
                VoiceFormatter.getValueLabel(Ll, change.kind, change.shift.value, locale),
            ),
            new VoiceTechnicalValue(
                voiceTab.technicalHabit(),
                voiceTab.range({
                    low: VoiceFormatter.formatValue(change.kind, change.habit.low, locale),
                    high: VoiceFormatter.formatValue(change.kind, change.habit.high, locale),
                    unit,
                }),
            ),
            new VoiceTechnicalValue(
                voiceTab.technicalGap(),
                voiceTab.technicalGapValue({
                    amount: DecimalLabel.format(Math.abs(change.shift.robustZScore), locale, 1),
                }),
            ),
            new VoiceTechnicalValue(
                voiceTab.technicalReference(),
                String(report.status.nbComparableEncounters),
            ),
            new VoiceTechnicalValue(
                voiceTab.technicalSpoken(),
                voiceTab.minutes({ minutes: report.status.spokenMinutes }),
            ),
            new VoiceTechnicalValue(voiceTab.technicalExcluded(), String(report.nbExcludedTurns)),
        ];
    }
}
