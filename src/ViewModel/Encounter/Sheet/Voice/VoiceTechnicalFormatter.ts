import type { TranslationFunctions } from '@/Localization';
import { DecimalLabel } from '@/Localization';
import type { ComparedVoiceView } from './Value/ComparedVoiceView';
import type { VoiceChange } from './Value/VoiceChange';
import { VoiceTechnicalRow } from './Value/VoiceTechnicalRow';
import { VoiceWording } from './VoiceWording';

/** VoiceTechnicalFormatter - the exact figures behind one change, the rows of the folded technical card. */
export class VoiceTechnicalFormatter {
    public static getRows(
        Ll: TranslationFunctions,
        locale: string,
        change: VoiceChange,
        comparison: ComparedVoiceView,
    ): readonly VoiceTechnicalRow[] {
        const voiceTab = Ll.voiceTab;
        const unit = VoiceWording.getUnit(Ll, change.kind);

        return [
            new VoiceTechnicalRow(
                voiceTab.technicalValue(),
                `${VoiceWording.formatValue(change.kind, change.value, locale)} ${unit}`,
            ),
            new VoiceTechnicalRow(
                voiceTab.technicalHabit(),
                voiceTab.range({
                    low: VoiceWording.formatValue(change.kind, change.habitLow, locale),
                    high: VoiceWording.formatValue(change.kind, change.habitHigh, locale),
                    unit,
                }),
            ),
            new VoiceTechnicalRow(
                voiceTab.technicalGap(),
                voiceTab.technicalGapValue({
                    amount: DecimalLabel.format(Math.abs(change.robustZScore), locale, 1),
                }),
            ),
            new VoiceTechnicalRow(voiceTab.technicalReference(), String(comparison.nbHabitEncounters)),
            new VoiceTechnicalRow(voiceTab.technicalSpoken(), voiceTab.minutes({ minutes: comparison.spokenMinutes })),
            new VoiceTechnicalRow(voiceTab.technicalExcluded(), String(comparison.nbExcludedTurns)),
        ];
    }
}
