import type { TranslationFunctions } from '@/Localization';
import { type ProsodyMeasure, ProsodyMeasureKind } from '@/Pipeline';
import { AspectCatalog } from './AspectCatalog';
import type { VoiceAspect } from './Value/VoiceAspect';
import { VoiceMeasureValue } from './Value/VoiceMeasureValue';
import { VoiceFormatter } from './VoiceFormatter';

/**
 * MeasureValueFormatter - the measured values as the tab lists them: the
 * monitored measures grouped by aspect in reading order, then the talk time.
 */
export class MeasureValueFormatter {
    public static getValues(
        measures: readonly ProsodyMeasure[],
        talkTimePercent: number | null,
        Ll: TranslationFunctions,
        locale: string,
    ): readonly VoiceMeasureValue[] {
        const values: VoiceMeasureValue[] = [];
        for (const measure of measures) {
            const aspect = AspectCatalog.getAspect(measure.kind);
            if (aspect !== null) {
                values.push(MeasureValueFormatter.getMeasureValue(measure.kind, aspect, measure.value, Ll, locale));
            } else if (measure.kind === ProsodyMeasureKind.TalkTime) {
                values.push(MeasureValueFormatter.getMeasureValue(measure.kind, null, measure.value, Ll, locale));
            }
        }
        const hasTalkTime = values.some((value) => value.kind === ProsodyMeasureKind.TalkTime);
        if (talkTimePercent !== null && !hasTalkTime) {
            values.push(
                MeasureValueFormatter.getMeasureValue(ProsodyMeasureKind.TalkTime, null, talkTimePercent, Ll, locale),
            );
        }

        return values.sort((left, right) => AspectCatalog.getRank(left.aspect) - AspectCatalog.getRank(right.aspect));
    }

    private static getMeasureValue(
        kind: ProsodyMeasureKind,
        aspect: VoiceAspect | null,
        value: number,
        Ll: TranslationFunctions,
        locale: string,
    ): VoiceMeasureValue {
        return new VoiceMeasureValue(
            kind,
            aspect,
            value,
            VoiceFormatter.getMeasureName(Ll, kind),
            VoiceFormatter.getValueLabel(Ll, kind, value, locale),
            VoiceFormatter.getMeasureNote(Ll, kind),
        );
    }
}
