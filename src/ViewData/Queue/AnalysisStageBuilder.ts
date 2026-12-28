import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { EncounterProgress } from '@/Pipeline';
import { AnalysisStage } from './AnalysisStage';
import { StageState } from './StageState';

/**
 * AnalysisStageBuilder - the one rule both the queue and the analysis screen
 * use to turn an encounter's step progress into the stages the therapist reads.
 */
export class AnalysisStageBuilder {
    public static readonly VOICE_STEPS: readonly StepKey[] = [StepKey.Vad, StepKey.Segmenting];
    public static readonly TEXT_STEPS: readonly StepKey[] = [StepKey.Asr];
    public static readonly SPEAKER_STEPS: readonly StepKey[] = [StepKey.SpeakerAttribution];
    /** The pipeline stages in order, each one the steps it folds. */
    public static readonly STAGE_STEPS: ReadonlyArray<readonly StepKey[]> = [
        AnalysisStageBuilder.VOICE_STEPS,
        AnalysisStageBuilder.TEXT_STEPS,
        AnalysisStageBuilder.SPEAKER_STEPS,
    ];

    public constructor(private readonly localization: Localization) {}

    /** One stage for a step group, whatever its queue state: Todo until the item completes. */
    public getStageOf(
        steps: readonly StepKey[],
        progress: EncounterProgress,
        runningStep: StepKey | null,
        detail: string,
    ): AnalysisStage {
        return new AnalysisStage(
            this.getStageTitleOf(steps[0]),
            detail,
            this.getStageStateOfSteps(steps, progress, runningStep),
        );
    }

    /** The mean ratio of the stage's queued steps, null when none is queued. */
    public getStageRatioOf(progress: EncounterProgress, steps: readonly StepKey[]): number | null {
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
    ): StageState {
        if (runningStep !== null && steps.includes(runningStep)) {
            return StageState.Running;
        }
        const ratio = this.getStageRatioOf(progress, steps);
        if (ratio !== null && ratio >= 1) {
            return StageState.Done;
        }

        return StageState.Todo;
    }

    /** The stages the encounter queued, in pipeline order; stages without an item are skipped. */
    public getStagesOf(progress: EncounterProgress, runningStep: StepKey | null): AnalysisStage[] {
        const stages: AnalysisStage[] = [];
        for (const steps of AnalysisStageBuilder.STAGE_STEPS) {
            if (this.getStageRatioOf(progress, steps) === null) {
                continue;
            }
            stages.push(this.getStageOf(steps, progress, runningStep, ''));
        }

        return stages;
    }

    public getStageTitleOf(step: StepKey): string {
        const queue = this.translationFunctions().queue;
        if (step === StepKey.Asr) {
            return queue.text();
        }
        if (step === StepKey.SpeakerAttribution) {
            return queue.speakers();
        }

        return queue.voice();
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(AnalysisStageBuilder, () => new AnalysisStageBuilder(Container.get(Localization)));
