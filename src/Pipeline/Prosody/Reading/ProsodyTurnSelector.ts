import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { VoiceLabel } from '../../Diarize/Value/VoiceLabel';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import { ProsodyTurnSelection } from '../MergedTurn/Value/ProsodyTurnSelection';
import { ProsodyTurnRoute } from './Value/ProsodyTurnRoute';

/**
 * ProsodyTurnSelector - keeps the attributed turns whose speaker voice was
 * measured reliably enough: a named voice with a confidence at or above the
 * policy floor, never an unattributed or doubtful turn. The turns stay in
 * reading order and the excluded count is kept for the reading.
 */
export class ProsodyTurnSelector {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public getRoute(turn: SpeechTurn): ProsodyTurnRoute {
        if (!this.isRetained(turn)) {
            return ProsodyTurnRoute.Excluded;
        }

        return turn.speakerLabel === VoiceLabel.PATIENT ? ProsodyTurnRoute.Patient : ProsodyTurnRoute.Therapist;
    }

    public select(turns: readonly SpeechTurn[]): ProsodyTurnSelection {
        const orderedTurns = [...turns].sort(
            (first, second) => first.startTime - second.startTime || first.endTime - second.endTime,
        );
        const retainedTurns: SpeechTurn[] = [];
        let nbExcludedTurns = 0;
        for (const turn of orderedTurns) {
            if (this.getRoute(turn) !== ProsodyTurnRoute.Excluded) {
                retainedTurns.push(turn);
                continue;
            }
            nbExcludedTurns += 1;
        }

        return new ProsodyTurnSelection(retainedTurns, nbExcludedTurns);
    }

    private isRetained(turn: SpeechTurn): boolean {
        if (turn.speakerLabel !== VoiceLabel.PATIENT && turn.speakerLabel !== VoiceLabel.THERAPIST) {
            return false;
        }
        if (turn.speakerConfidence === null || turn.speakerConfidence < this.policy.coverageFloor.minSpeakerConfidence) {
            return false;
        }

        return turn.endTime > turn.startTime;
    }
}

Container.register(ProsodyTurnSelector, () => new ProsodyTurnSelector(Container.get(ProsodyMeasurePolicy)));
