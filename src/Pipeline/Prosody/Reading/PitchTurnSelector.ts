import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import { RejectedMeasure, RejectedMeasureKind } from '../Measure/Value/RejectedMeasure';
import { PitchSelection } from './Value/PitchSelection';
import type { ProsodyTurn } from './Value/ProsodyTurn';

/**
 * PitchTurnSelector - the two pitch filters of the encounter: first the
 * physiological [50, 450] Hz bounds, then the octave-error rejection around the
 * encounter median. A turn leaving either bound is a RejectedMeasure; the other
 * turns form the median and the voiced-frame weighted variability.
 */
export class PitchTurnSelector {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public select(prosodyTurns: readonly ProsodyTurn[]): PitchSelection {
        const physiologicSelection = this.applyPhysiologicFilter(prosodyTurns);
        if (physiologicSelection.retainedTurns.length === 0) {
            return physiologicSelection;
        }

        return this.applyOctaveFilter(physiologicSelection);
    }

    private applyPhysiologicFilter(prosodyTurns: readonly ProsodyTurn[]): PitchSelection {
        const retainedTurns: ProsodyTurn[] = [];
        const rejected: RejectedMeasure[] = [];
        for (const turn of prosodyTurns) {
            const hz = turn.row.getMedianPitchHz();
            if (hz <= 0) {
                continue;
            }
            if (this.policy.isPitchInBounds(hz)) {
                retainedTurns.push(turn);
                continue;
            }
            rejected.push(this.buildRejected(turn, hz));
        }

        return new PitchSelection(retainedTurns, rejected);
    }

    private applyOctaveFilter(selection: PitchSelection): PitchSelection {
        const initialMedianHz = Statistics.getMedianOf(
            selection.retainedTurns.map((turn) => turn.row.getMedianPitchHz()),
        );
        const retainedTurns: ProsodyTurn[] = [];
        const rejected = [...selection.rejected];
        for (const turn of selection.retainedTurns) {
            const hz = turn.row.getMedianPitchHz();
            if (this.isWithinOctave(hz, initialMedianHz)) {
                retainedTurns.push(turn);
                continue;
            }
            rejected.push(this.buildRejected(turn, hz));
        }

        return new PitchSelection(retainedTurns, rejected);
    }

    private isWithinOctave(hz: number, medianHz: number): boolean {
        return hz >= medianHz / 2 && hz <= medianHz * 2;
    }

    private buildRejected(turn: ProsodyTurn, hz: number): RejectedMeasure {
        return new RejectedMeasure(
            RejectedMeasureKind.Pitch,
            hz,
            turn.getDurationMs(),
            RejectedMeasure.getTimeLabelOf(turn.turn.startTime),
        );
    }
}

Container.register(PitchTurnSelector, () => new PitchTurnSelector(Container.get(ProsodyMeasurePolicy)));
