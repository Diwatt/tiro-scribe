import { Container } from '@/Core/Container';
import type { PauseInterval } from '../MergedTurn/Value/PauseInterval';
import { ProsodyMeasurePolicy } from './Value/ProsodyMeasurePolicy';
import { RejectedMeasure, RejectedMeasureKind } from './Value/RejectedMeasure';

/**
 * RejectedMeasureFinder - the samples quality control throws away: the pitch
 * turns rejected by the adaptive selector, the merged turns outside the
 * physiological bounds, and a silence too long to be a pause. Each rejection
 * keeps the value, the duration and the encounter time it occurred at.
 */
export class RejectedMeasureFinder {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public find(
        pauses: readonly PauseInterval[],
        rejectedPitch: readonly RejectedMeasure[],
        rejectedArticulation: readonly RejectedMeasure[],
    ): RejectedMeasure[] {
        return [...rejectedPitch, ...rejectedArticulation, ...this.findRejectedPauses(pauses)];
    }

    private findRejectedPauses(pauses: readonly PauseInterval[]): RejectedMeasure[] {
        const rejected: RejectedMeasure[] = [];
        for (const pause of pauses) {
            if (this.policy.isPauseOutOfBounds(pause.getDurationMs())) {
                rejected.push(
                    new RejectedMeasure(
                        RejectedMeasureKind.Pause,
                        Math.round(pause.getDurationMs() / 1000),
                        pause.getDurationMs(),
                        RejectedMeasure.getTimeLabelOf(pause.startMs),
                    ),
                );
            }
        }

        return rejected;
    }
}

Container.register(RejectedMeasureFinder, () => new RejectedMeasureFinder(Container.get(ProsodyMeasurePolicy)));
