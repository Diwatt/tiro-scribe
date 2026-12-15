import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { ProsodyTurnSelection } from './Value/ProsodyTurnSelection';
import { SpeechAct } from './Value/SpeechAct';

/**
 * SpeechActMerger - folds the adjacent ASR segments of one speaker into a
 * single speech act. An excluded or unattributed turn is its own act and
 * breaks the run: two patient turns separated by a doubtful turn never merge,
 * so the doubtful silence never becomes an intra-act pause.
 */
export class SpeechActMerger {
    public merge(turns: readonly SpeechTurn[], selection: ProsodyTurnSelection): SpeechAct[] {
        const retainedIds = new Set(selection.retainedTurns.map((turn) => turn.id));
        const orderedTurns = [...turns].sort(
            (first, second) => first.startTime - second.startTime || first.endTime - second.endTime,
        );
        const acts: SpeechAct[] = [];
        for (const turn of orderedTurns) {
            if (!retainedIds.has(turn.id)) {
                acts.push(this.buildAct(turn, false));
                continue;
            }
            const previous = acts[acts.length - 1];
            if (previous?.isRetained && previous.speakerLabel === turn.speakerLabel) {
                acts[acts.length - 1] = this.extendAct(previous, turn);
                continue;
            }
            acts.push(this.buildAct(turn, true));
        }

        return acts;
    }

    private buildAct(turn: SpeechTurn, isRetained: boolean): SpeechAct {
        return new SpeechAct(turn.speakerLabel, turn.startTime, turn.endTime, [turn], isRetained);
    }

    private extendAct(act: SpeechAct, turn: SpeechTurn): SpeechAct {
        return new SpeechAct(
            act.speakerLabel,
            Math.min(act.startTime, turn.startTime),
            Math.max(act.endTime, turn.endTime),
            [...act.turns, turn],
            true,
        );
    }
}

Container.register(SpeechActMerger, () => new SpeechActMerger());
