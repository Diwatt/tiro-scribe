import { SpeechTurnProsodyMode } from '../../Prosody/SpeechTurn/Value/SpeechTurnProsodyMode';
import { SpeechTurnProsodyTiming } from '../../Prosody/SpeechTurn/Value/SpeechTurnProsodyTiming';

/**
 * ProsodyTurnTotal - the turns one prosody pass measured, added up: how many
 * patient and therapist turns ran and where their time went. The step logs one
 * line per encounter with these totals instead of one line per turn.
 */
export class ProsodyTurnTotal {
    public constructor(
        public readonly nbPatientTurns: number = 0,
        public readonly nbTherapistTurns: number = 0,
        public readonly timing: SpeechTurnProsodyTiming = new SpeechTurnProsodyTiming(0, 0, 0, 0, 0),
    ) {}

    public getNbTurns(): number {
        return this.nbPatientTurns + this.nbTherapistTurns;
    }

    /** The same totals with one more measured turn. */
    public withTurn(mode: SpeechTurnProsodyMode, timing: SpeechTurnProsodyTiming): ProsodyTurnTotal {
        const isPatientTurn = mode === SpeechTurnProsodyMode.Full;

        return new ProsodyTurnTotal(
            this.nbPatientTurns + (isPatientTurn ? 1 : 0),
            this.nbTherapistTurns + (isPatientTurn ? 0 : 1),
            new SpeechTurnProsodyTiming(
                this.timing.crepeMs + timing.crepeMs,
                this.timing.periodicityMs + timing.periodicityMs,
                this.timing.highFrequencyMs + timing.highFrequencyMs,
                this.timing.syllablesMs + timing.syllablesMs,
                this.timing.otherMs + timing.otherMs,
            ),
        );
    }
}
