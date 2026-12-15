import type { ProsodyMeasureKind } from './ProsodyMeasureKind';
import type { ResponseDelaySummary } from './ResponseDelaySummary';

/** The encounter measure values and the response delay detail the reading exposes. */
export class ProsodyAggregate {
    public constructor(
        public readonly values: ReadonlyMap<ProsodyMeasureKind, number>,
        public readonly responseDelay: ResponseDelaySummary | null,
    ) {}
}
