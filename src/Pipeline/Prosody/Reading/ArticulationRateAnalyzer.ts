import { Container } from '@/Core/Container';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { VoiceLabel } from '../../Diarize/Value/VoiceLabel';
import type { SpeechAct } from '../Acts/Value/SpeechAct';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import { RejectedMeasure, RejectedMeasureKind } from '../Measure/Value/RejectedMeasure';
import { ArticulationSample } from './Value/ArticulationSample';
import { ArticulationSelection } from './Value/ArticulationSelection';

/**
 * ArticulationRateAnalyzer - syllable rate of each retained patient speech act
 * from persisted acoustic nuclei over vad phonation; legacy rows without count
 * make the act ignored. Acts under 500 ms are never rejected, longer
 * out-of-bounds ones become RejectedMeasure and leave the aggregate.
 */
export class ArticulationRateAnalyzer {
    public static readonly MIN_REJECT_PHONATION_MS = 500;

    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public analyze(acts: readonly SpeechAct[], rows: readonly TurnProsodyMetrics[]): ArticulationSelection {
        const rowsByTurnId = new Map(rows.map((row) => [row.getTurnId(), row] as const));
        const samples: ArticulationSample[] = [];
        const rejected: RejectedMeasure[] = [];
        for (const act of acts) {
            if (!act.isRetained || act.speakerLabel !== VoiceLabel.PATIENT) {
                continue;
            }
            const phonationMs = act.getPhonationMs();
            if (phonationMs <= 0) {
                continue;
            }
            const nbSyllables = this.countNuclei(act, rowsByTurnId);
            if (nbSyllables === null || nbSyllables <= 0) {
                continue;
            }
            const sample = new ArticulationSample(act.startTime, nbSyllables, phonationMs);
            const syllablesPerSecond = sample.getSyllablesPerSecond();
            if (
                phonationMs >= ArticulationRateAnalyzer.MIN_REJECT_PHONATION_MS &&
                !this.policy.isArticulationInBounds(syllablesPerSecond)
            ) {
                rejected.push(
                    new RejectedMeasure(
                        RejectedMeasureKind.ArticulationRate,
                        syllablesPerSecond,
                        phonationMs,
                        RejectedMeasure.getTimeLabelOf(act.startTime),
                    ),
                );
                continue;
            }
            samples.push(sample);
        }

        return new ArticulationSelection(samples, rejected);
    }

    private countNuclei(act: SpeechAct, rowsByTurnId: ReadonlyMap<string, TurnProsodyMetrics>): number | null {
        let nbNuclei = 0;
        for (const turn of act.turns) {
            const row = rowsByTurnId.get(turn.id);
            if (row === undefined) {
                return null;
            }
            const turnNuclei = row.getNbSyllableNuclei();
            if (turnNuclei === null) {
                return null;
            }
            nbNuclei += turnNuclei;
        }

        return nbNuclei;
    }
}

Container.register(ArticulationRateAnalyzer, () => new ArticulationRateAnalyzer(Container.get(ProsodyMeasurePolicy)));
