import type { TranslationFunctions } from '@/Localization';
import { type EncounterProsodyComparison, ProsodyMeasureKind } from '@/Pipeline';
import { MomentTimelineView } from './Value/MomentTimelineView';

/**
 * MomentTimelineFormatter - the counted long pauses placed on the encounter
 * timeline, the ones behind the LongPauses rate: each mark sits at the middle
 * of its pause and the first one opens the transcript.
 */
export class MomentTimelineFormatter {
    public static getMoments(
        kind: ProsodyMeasureKind,
        report: EncounterProsodyComparison,
        Ll: TranslationFunctions,
    ): MomentTimelineView | null {
        const context = report.session;
        const firstPause = context.longPauses[0];
        if (kind !== ProsodyMeasureKind.LongPauses || firstPause === undefined || context.durationMs <= 0) {
            return null;
        }
        const positions = context.longPauses.map((pause) =>
            Math.min(1, (pause.startMs + pause.endMs) / 2 / context.durationMs),
        );
        const sentence =
            context.longPauses.length === 1
                ? Ll.voiceTab.momentsOne()
                : Ll.voiceTab.momentsMany({ count: context.longPauses.length });

        return new MomentTimelineView(positions, sentence, firstPause.startMs);
    }
}
