import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import type { EncounterProgress } from '@/Pipeline';
import { AnalysisStage } from './Value/AnalysisStage';
import { AnalysisStageStatus } from './Value/AnalysisStageStatus';

/**
 * AnalysisStageBuilder - the one rule both the queue and the analysis screen
 * use to turn an encounter's step progress into the stages the therapist reads.
 */
export class AnalysisStageBuilder {
    public static readonly VOICE_STEPS: readonly StepKey[] = [StepKey.Vad, StepKey.AsrSegmentPlanning];
    public static readonly TEXT_STEPS: readonly StepKey[] = [StepKey.Asr];
    public static readonly SPEAKER_STEPS: readonly StepKey[] = [StepKey.SpeakerAttribution];
    /** The voice measurement follows the speakers and reads the same audio. */
    public static readonly PROSODY_STEPS: readonly StepKey[] = [StepKey.Prosody];
    /** The pipeline stages in order, each one the steps it folds. */
    public static readonly STAGE_STEPS: ReadonlyArray<readonly StepKey[]> = [
        AnalysisStageBuilder.VOICE_STEPS,
        AnalysisStageBuilder.TEXT_STEPS,
        AnalysisStageBuilder.SPEAKER_STEPS,
    ];

    public constructor(private readonly localization: Localization) {}

    /** One stage for a step group, whatever its queue state: Todo until the item completes. */
    public getStage(
        steps: readonly StepKey[],
        progress: EncounterProgress,
        runningStep: StepKey | null,
        detail: string,
    ): AnalysisStage {
        return new AnalysisStage(
            this.getStageTitle(steps[0]),
            detail,
            this.getStageStateOfSteps(steps, progress, runningStep),
        );
    }

    /** The mean ratio of the stage's queued steps, null when none is queued. */
    public getStageRatio(progress: EncounterProgress, steps: readonly StepKey[]): number | null {
        const ratios = steps
            .map((step) => progress.getStepRatio(step))
            .filter((ratio): ratio is number => ratio !== null);
        if (ratios.length === 0) {
            return null;
        }

        return ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
    }

    /** Done once every folded step is whole, Running while the worker runs one of them, Todo otherwise. */
    public getStageStateOfSteps(
        steps: readonly StepKey[],
        progress: EncounterProgress,
        runningStep: StepKey | null,
    ): AnalysisStageStatus {
        if (runningStep !== null && steps.includes(runningStep)) {
            return AnalysisStageStatus.Running;
        }
        const ratio = this.getStageRatio(progress, steps);
        if (ratio !== null && ratio >= 1) {
            return AnalysisStageStatus.Done;
        }

        return AnalysisStageStatus.Todo;
    }

    /** The stages the encounter queued, in pipeline order; stages without an item are skipped. */
    public getStages(progress: EncounterProgress, runningStep: StepKey | null): AnalysisStage[] {
        const stages: AnalysisStage[] = [];
        for (const steps of AnalysisStageBuilder.STAGE_STEPS) {
            if (this.getStageRatio(progress, steps) === null) {
                continue;
            }
            stages.push(this.getStage(steps, progress, runningStep, ''));
        }

        return stages;
    }

    public getStageTitle(step: StepKey): string {
        const queue = this.localization.getLL().queue;
        if (step === StepKey.Asr) {
            return queue.text();
        }
        if (step === StepKey.SpeakerAttribution) {
            return queue.speakers();
        }
        if (step === StepKey.Prosody) {
            return queue.voiceMeasurement();
        }

        return queue.voice();
    }
}

Container.register(AnalysisStageBuilder, () => new AnalysisStageBuilder(Container.get(Localization)));
