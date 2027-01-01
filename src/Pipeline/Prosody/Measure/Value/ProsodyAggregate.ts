import type { PauseInterval } from '../../MergedTurn/Value/PauseInterval';
import type { ProsodyMeasureKind } from './ProsodyMeasureKind';
import type { ResponseDelaySummary } from './ResponseDelaySummary';

/** The encounter measure values, the response delay detail and the counted long
 * pauses the reading exposes. */
export class ProsodyAggregate {
    public constructor(
        public readonly values: ReadonlyMap<ProsodyMeasureKind, number>,
        public readonly responseDelay: ResponseDelaySummary | null,
        public readonly longPauses: readonly PauseInterval[] = [],
    ) {}
}
