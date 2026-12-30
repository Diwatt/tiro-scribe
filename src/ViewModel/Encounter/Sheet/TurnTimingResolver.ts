import { Container } from '@/Core/Container';
import { SpeechTurn } from '@/Entity';
import { TurnCue, TurnCueKind } from './Value/TurnCue';
import { TurnTiming } from './Value/TurnTiming';

/**
 * TurnTimingResolver - the timing cue shown before each transcript turn, read
 * from the stored turn bounds: overlap, response delay or long silence.
 */
export class TurnTimingResolver {
    public resolve(speechTurns: readonly SpeechTurn[]): ReadonlyMap<string, TurnTiming> {
        const orderedTurns = [...speechTurns].sort(
            (first, second) => first.startTime - second.startTime || first.endTime - second.endTime,
        );
        const timings = new Map<string, TurnTiming>();
        for (const [index, speechTurn] of orderedTurns.entries()) {
            const previousTurn = orderedTurns[index - 1];
            const cue = previousTurn === undefined ? null : this.getCue(previousTurn, speechTurn);
            timings.set(speechTurn.id, cue === null ? TurnTiming.NONE : new TurnTiming(cue));
        }

        return timings;
    }

    private getCue(previousTurn: SpeechTurn, currentTurn: SpeechTurn): TurnCue | null {
        const overlapMs = previousTurn.endTime - currentTurn.startTime;
        if (overlapMs > 0) {
            return new TurnCue(TurnCueKind.Overlap, overlapMs);
        }
        const gapMs = currentTurn.startTime - previousTurn.endTime;
        if (gapMs <= 0) {
            return null;
        }
        if (this.isResponsePair(previousTurn, currentTurn)) {
            return new TurnCue(TurnCueKind.ResponseDelay, gapMs);
        }
        if (gapMs > TurnCue.NOTABLE_GAP_MS) {
            return new TurnCue(TurnCueKind.Silence, gapMs);
        }

        return null;
    }

    private isResponsePair(previousTurn: SpeechTurn, currentTurn: SpeechTurn): boolean {
        return (
            previousTurn.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL &&
            currentTurn.speakerLabel !== SpeechTurn.THERAPIST_SPEAKER_LABEL
        );
    }
}

Container.register(TurnTimingResolver, () => new TurnTimingResolver());
