import type { ProsodyMeasureKind } from '../../Measure/Value/ProsodyMeasureKind';
import type { VoiceHistoryBand } from './VoiceHistoryBand';
import type { VoiceHistoryPoint } from './VoiceHistoryPoint';

/** One measure's history for a patient, oldest first, with the habit band the
 * encounter analysis computes (null until the habit is established). */
export class VoiceHistorySeries {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly points: readonly VoiceHistoryPoint[],
        public readonly habit: VoiceHistoryBand | null,
    ) {}
}
