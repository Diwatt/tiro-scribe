import { WitnessSignalKind } from './WitnessCause';
import type { WitnessSignal } from './WitnessSignal';

/**
 * WitnessReport - what the surgical witness reads over one collated transcript:
 * the raised signals, and the turn/span views the UI and M4 consume. An empty
 * report is the healthy answer (no track, or nothing doubtful).
 */
export class WitnessReport {
    public constructor(public readonly signals: readonly WitnessSignal[]) {}

    public hasSignals(): boolean {
        return this.signals.length > 0;
    }

    /** The holes: native speech the reference transcript never carried. */
    public getMissedSpeech(): readonly WitnessSignal[] {
        return this.signals.filter((signal) => signal.cause.kind === WitnessSignalKind.MissedSpeech);
    }

    /** The doubtful reference turns, once each, in reading order. */
    public getUncertainTurnIds(): readonly string[] {
        const turnIds: string[] = [];
        for (const signal of this.signals) {
            if (
                signal.cause.kind === WitnessSignalKind.UncertainTurn &&
                signal.turnId != null &&
                !turnIds.includes(signal.turnId)
            ) {
                turnIds.push(signal.turnId);
            }
        }

        return turnIds;
    }
}
