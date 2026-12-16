import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { Statistics } from '@/Math';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import type { ProsodyTurn } from './Value/ProsodyTurn';
import { VoicedCoverage } from './Value/VoicedCoverage';

/**
 * VoicedCoverageMeasurer - checks whether the patient's retained turns are
 * measured and voiced enough to compare: at least the policy share of turns
 * measured and at least the policy average voiced ratio on those measured turns.
 */
export class VoicedCoverageMeasurer {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public measure(patientTurns: readonly SpeechTurn[], prosodyTurns: readonly ProsodyTurn[]): VoicedCoverage {
        const nbVoicedPatientTurns = prosodyTurns.filter((turn) => turn.isVoiced()).length;
        if (patientTurns.length === 0) {
            return new VoicedCoverage(nbVoicedPatientTurns, false);
        }
        const measuredTurns = prosodyTurns.filter((turn) => turn.isMeasured());
        if (measuredTurns.length / patientTurns.length < this.policy.minMeasuredTurnRatio) {
            return new VoicedCoverage(nbVoicedPatientTurns, false);
        }
        const voicedRatio = Statistics.getAverageOf(measuredTurns.map((turn) => turn.row.getVoicedRatio()));

        return new VoicedCoverage(nbVoicedPatientTurns, voicedRatio >= this.policy.minVoicedRatio);
    }
}

Container.register(VoicedCoverageMeasurer, () => new VoicedCoverageMeasurer(Container.get(ProsodyMeasurePolicy)));
