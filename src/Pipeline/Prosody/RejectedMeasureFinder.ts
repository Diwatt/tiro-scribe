import { Container } from '@/Core/Container';
import type { PauseSpan } from './Value/PauseSpan';
import { ProsodyMeasurePolicy } from './Value/ProsodyMeasurePolicy';
import type { ProsodyTurn } from './Value/ProsodyTurn';
import { RejectedMeasure, RejectedMeasureKind } from './Value/RejectedMeasure';

/**
 * RejectedMeasureFinder - the samples quality control throws away: the pitch
 * turns already rejected by the adaptive selector, a subject turn whose rate
 * leaves the physiological bounds, a silence too long to be a pause. Each
 * rejection keeps the value, the duration and the session time it occurred at.
 */
export class RejectedMeasureFinder {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public find(
        prosodyTurns: readonly ProsodyTurn[],
        pauses: readonly PauseSpan[],
        rejectedPitch: readonly RejectedMeasure[],
    ): RejectedMeasure[] {
        return [...rejectedPitch, ...this.findRejectedPace(prosodyTurns), ...this.findRejectedPauses(pauses)];
    }

    private findRejectedPace(prosodyTurns: readonly ProsodyTurn[]): RejectedMeasure[] {
        const rejected: RejectedMeasure[] = [];
        for (const prosodyTurn of prosodyTurns) {
            const wordsPerMinute = prosodyTurn.row.getSpeakingRateWordsPerMinute();
            if (wordsPerMinute > 0 && !this.policy.isPaceInBounds(wordsPerMinute)) {
                rejected.push(
                    new RejectedMeasure(
                        RejectedMeasureKind.Pace,
                        wordsPerMinute,
                        prosodyTurn.getDurationMs(),
                        RejectedMeasure.getTimeLabelOf(prosodyTurn.turn.startTime),
                    ),
                );
            }
        }

        return rejected;
    }

    private findRejectedPauses(pauses: readonly PauseSpan[]): RejectedMeasure[] {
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
