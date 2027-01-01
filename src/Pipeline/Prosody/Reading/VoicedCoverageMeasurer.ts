import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import type { ProsodyTurn } from './Value/ProsodyTurn';
import { VoicedTurnCoverage } from './Value/VoicedTurnCoverage';

/**
 * VoicedCoverageMeasurer - checks whether the patient's retained turns are
 * measured and voiced enough to compare: measured-turn share, frame-weighted
 * voiced ratio and voiced duration floor.
 */
export class VoicedCoverageMeasurer {
    /** CREPE analyses 1024-sample frames at 16 kHz without overlap: one frame lasts 64 ms. */
    public static readonly FRAME_DURATION_MS = 64;

    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public measure(patientTurns: readonly SpeechTurn[], prosodyTurns: readonly ProsodyTurn[]): VoicedTurnCoverage {
        const nbVoicedPatientTurns = prosodyTurns.filter((turn) => turn.isVoiced()).length;
        if (patientTurns.length === 0) {
            return new VoicedTurnCoverage(nbVoicedPatientTurns, false);
        }
        const measuredTurns = prosodyTurns.filter((turn) => turn.isMeasured());
        if (measuredTurns.length / patientTurns.length < this.policy.coverageFloor.minMeasuredTurnRatio) {
            return new VoicedTurnCoverage(nbVoicedPatientTurns, false);
        }
        let totalFrames = 0;
        let voicedFrames = 0;
        for (const turn of measuredTurns) {
            totalFrames += turn.row.getNbFrames();
            voicedFrames += turn.getVoicedFrameWeight();
        }
        const weightedVoicedRatio = totalFrames > 0 ? voicedFrames / totalFrames : 0;
        const voicedMs = voicedFrames * VoicedCoverageMeasurer.FRAME_DURATION_MS;
        const hasSufficientCoverage =
            weightedVoicedRatio >= this.policy.coverageFloor.minVoicedRatio && voicedMs >= this.policy.coverageFloor.minVoicedMs;

        return new VoicedTurnCoverage(nbVoicedPatientTurns, hasSufficientCoverage);
    }
}

Container.register(VoicedCoverageMeasurer, () => new VoicedCoverageMeasurer(Container.get(ProsodyMeasurePolicy)));
