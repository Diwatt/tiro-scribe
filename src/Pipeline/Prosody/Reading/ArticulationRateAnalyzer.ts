import { Container } from '@/Core/Container';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import { RejectedMeasure, RejectedMeasureKind } from '../Measure/Value/RejectedMeasure';
import type { MergedTurn } from '../MergedTurn/Value/MergedTurn';
import type { VoiceActivityTrace } from '../Quality/Value/VoiceActivityTrace';
import { ArticulationSample } from './Value/ArticulationSample';
import { ArticulationSelection } from './Value/ArticulationSelection';

/**
 * ArticulationRateAnalyzer - syllable rate of each retained patient merged turn
 * from persisted syllable counts over the trace voiced time inside the merged
 * turn; legacy rows or a missing trace are ignored, merged turns >= 500 ms out
 * of bounds are rejected.
 */
export class ArticulationRateAnalyzer {
    public static readonly MIN_REJECT_PHONATION_MS = 500;

    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public analyze(
        mergedTurns: readonly MergedTurn[],
        rows: readonly TurnProsodyMetrics[],
        trace: VoiceActivityTrace,
    ): ArticulationSelection {
        const rowsByTurnId = new Map(rows.map((row) => [row.getTurnId(), row] as const));
        const samples: ArticulationSample[] = [];
        const rejected: RejectedMeasure[] = [];
        for (const mergedTurn of mergedTurns) {
            if (!mergedTurn.isRetainedPatient()) {
                continue;
            }
            const sample = this.buildSample(mergedTurn, rowsByTurnId, trace);
            if (sample === null) {
                continue;
            }
            if (this.shouldReject(sample)) {
                rejected.push(this.buildRejected(mergedTurn, sample));
                continue;
            }
            samples.push(sample);
        }

        return new ArticulationSelection(samples, rejected);
    }

    private buildRejected(mergedTurn: MergedTurn, sample: ArticulationSample): RejectedMeasure {
        return new RejectedMeasure(
            RejectedMeasureKind.ArticulationRate,
            sample.getSyllablesPerSecond(),
            sample.phonationMs,
            RejectedMeasure.getTimeLabelOf(mergedTurn.startTime),
        );
    }

    private buildSample(
        mergedTurn: MergedTurn,
        rowsByTurnId: ReadonlyMap<string, TurnProsodyMetrics>,
        trace: VoiceActivityTrace,
    ): ArticulationSample | null {
        const phonationMs = trace.getVoicedMsIn(mergedTurn.startTime, mergedTurn.endTime);
        if (phonationMs <= 0) {
            return null;
        }
        const nbSyllables = this.countSyllables(mergedTurn, rowsByTurnId);
        if (nbSyllables === null || nbSyllables <= 0) {
            return null;
        }

        return new ArticulationSample(mergedTurn.startTime, nbSyllables, phonationMs);
    }


    private shouldReject(sample: ArticulationSample): boolean {
        return (
            sample.phonationMs >= ArticulationRateAnalyzer.MIN_REJECT_PHONATION_MS &&
            !this.policy.isArticulationInBounds(sample.getSyllablesPerSecond())
        );
    }

    private countSyllables(
        mergedTurn: MergedTurn,
        rowsByTurnId: ReadonlyMap<string, TurnProsodyMetrics>,
    ): number | null {
        let nbSyllables = 0;
        for (const turn of mergedTurn.turns) {
            const row = rowsByTurnId.get(turn.id);
            if (row === undefined) {
                return null;
            }
            const turnSyllables = row.getNbSyllables();
            if (turnSyllables === null) {
                return null;
            }
            nbSyllables += turnSyllables;
        }

        return nbSyllables;
    }
}

Container.register(ArticulationRateAnalyzer, () => new ArticulationRateAnalyzer(Container.get(ProsodyMeasurePolicy)));
