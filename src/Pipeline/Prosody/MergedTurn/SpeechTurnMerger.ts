import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { ProsodyTurnSelection } from './Value/ProsodyTurnSelection';
import { MergedTurn } from './Value/MergedTurn';

/**
 * SpeechTurnMerger - folds adjacent ASR segments of one speaker into a single
 * merged turn. An excluded or unattributed turn is its own merged turn and
 * breaks the run: two patient turns separated by a doubtful turn never merge,
 * so the doubtful silence never becomes a pause inside a merged turn.
 */
export class SpeechTurnMerger {
    public merge(turns: readonly SpeechTurn[], selection: ProsodyTurnSelection): MergedTurn[] {
        const retainedIds = new Set(selection.retainedTurns.map((turn) => turn.id));
        const orderedTurns = [...turns].sort(
            (first, second) => first.startTime - second.startTime || first.endTime - second.endTime,
        );
        const mergedTurns: MergedTurn[] = [];
        for (const turn of orderedTurns) {
            if (!retainedIds.has(turn.id)) {
                mergedTurns.push(this.buildMergedTurn(turn, false));
                continue;
            }
            const previous = mergedTurns[mergedTurns.length - 1];
            if (previous?.isRetained && previous.speakerLabel === turn.speakerLabel) {
                mergedTurns[mergedTurns.length - 1] = this.extendMergedTurn(previous, turn);
                continue;
            }
            mergedTurns.push(this.buildMergedTurn(turn, true));
        }

        return mergedTurns;
    }

    private buildMergedTurn(turn: SpeechTurn, isRetained: boolean): MergedTurn {
        return new MergedTurn(turn.speakerLabel, turn.startTime, turn.endTime, [turn], isRetained);
    }

    private extendMergedTurn(mergedTurn: MergedTurn, turn: SpeechTurn): MergedTurn {
        return new MergedTurn(
            mergedTurn.speakerLabel,
            Math.min(mergedTurn.startTime, turn.startTime),
            Math.max(mergedTurn.endTime, turn.endTime),
            [...mergedTurn.turns, turn],
            true,
        );
    }
}

Container.register(SpeechTurnMerger, () => new SpeechTurnMerger());
