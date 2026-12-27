import type { ProsodyMeasureKind } from '../../Measure/Value/ProsodyMeasureKind';
import type { HabitStatus } from './HabitStatus';
import type { VoiceHistorySeries } from './VoiceHistorySeries';

/** The patient's voice history around a reference encounter: one series per
 * requested measure and the habit status that reference reaches. */
export class VoiceHistory {
    public constructor(
        public readonly series: ReadonlyMap<ProsodyMeasureKind, VoiceHistorySeries>,
        public readonly habitStatus: HabitStatus,
        public readonly referenceEncounterId: string,
    ) {}

    public getSeriesOf(kind: ProsodyMeasureKind): VoiceHistorySeries | null {
        return this.series.get(kind) ?? null;
    }
}
