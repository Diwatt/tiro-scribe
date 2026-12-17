import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/StepKey';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { EncounterProgress } from '@/Pipeline';
import type { QueuedEncounterProgress } from '@/State/QueuedEncounterProgress';
import { AnalysisStage } from './AnalysisStage';
import { EncounterScreenDisplay } from '../Encounter/EncounterScreenDisplay';
import { QueuedEncounter } from './QueuedEncounter';
import { RunningEncounter } from './RunningEncounter';
import { StageState } from './StageState';

/**
 * QueueDisplay – the transcription queue's presentation: it translates the
 * queued encounters and their step progress into the home tile and the
 * queue screen models. The pipeline steps fold into the stages the
 * therapist reads: voice detection and its segment plan read as one stage.
 */
export class QueueDisplay {
    /** The stages in pipeline order, each one the steps it folds. */
    public static readonly STAGE_STEPS: ReadonlyArray<readonly StepKey[]> = [
        [StepKey.Vad, StepKey.Segmenting],
        [StepKey.Asr],
        [StepKey.SpeakerAttribution],
    ];

    public constructor(
        private readonly localization: Localization,
        private readonly encounterScreenDisplay: EncounterScreenDisplay,
    ) {}

    /** The stage title of the step the worker runs, the home tile's detail;
     * empty when the encounter is not the running one. */
    public getRunningDetailOf(queuedEncounter: QueuedEncounterProgress): string {
        if (queuedEncounter.runningStep === null) {
            return '';
        }

        return this.getStageTitleOf(queuedEncounter.runningStep);
    }

    public getRunningEncounterOf(queuedEncounter: QueuedEncounterProgress): RunningEncounter {
        const stages = this.getStagesOf(queuedEncounter);
        const runningStageSteps = QueueDisplay.STAGE_STEPS.find(
            (steps) => queuedEncounter.runningStep !== null && steps.includes(queuedEncounter.runningStep),
        );

        return RunningEncounter.create(
            this.encounterScreenDisplay.getTitleOf(queuedEncounter.encounter.getCreatedAt()),
            this.encounterScreenDisplay.getDurationOf(queuedEncounter.encounter.getTotalDuration()),
            stages,
            runningStageSteps === undefined ? 0 : (this.getStageRatioOf(queuedEncounter.progress, runningStageSteps) ?? 0),
        );
    }

    public getWaitingEncountersOf(queuedEncounters: readonly QueuedEncounterProgress[]): QueuedEncounter[] {
        const translationFunctions = this.translationFunctions();

        return queuedEncounters.map(
            (queuedEncounter) =>
                new QueuedEncounter(
                    queuedEncounter.encounter.getUuid(),
                    this.encounterScreenDisplay.getTitleOf(queuedEncounter.encounter.getCreatedAt()),
                    `${this.encounterScreenDisplay.getDurationOf(queuedEncounter.encounter.getTotalDuration())} · ${translationFunctions.queue.pending()}`,
                ),
        );
    }

    /** The stages the encounter queued, each Done once its steps are whole,
     * Running while the worker runs one of its steps, Todo otherwise. */
    private getStagesOf(queuedEncounter: QueuedEncounterProgress): AnalysisStage[] {
        const stages: AnalysisStage[] = [];
        for (const steps of QueueDisplay.STAGE_STEPS) {
            const ratio = this.getStageRatioOf(queuedEncounter.progress, steps);
            if (ratio === null) {
                continue;
            }
            stages.push(new AnalysisStage(this.getStageTitleOf(steps[0]), '', this.getStageStateOf(queuedEncounter, steps, ratio)));
        }

        return stages;
    }

    /** The mean ratio of the stage's queued steps, null when none is queued. */
    private getStageRatioOf(progress: EncounterProgress, steps: readonly StepKey[]): number | null {
        const ratios = steps
            .map((step) => progress.getStepRatio(step))
            .filter((ratio): ratio is number => ratio !== null);
        if (ratios.length === 0) {
            return null;
        }

        return ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
    }

    private getStageStateOf(queuedEncounter: QueuedEncounterProgress, steps: readonly StepKey[], ratio: number): StageState {
        if (queuedEncounter.runningStep !== null && steps.includes(queuedEncounter.runningStep)) {
            return StageState.Running;
        }
        if (ratio >= 1) {
            return StageState.Done;
        }

        return StageState.Todo;
    }

    private getStageTitleOf(step: StepKey): string {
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

Container.register(
    QueueDisplay,
    () => new QueueDisplay(Container.get(Localization), Container.get(EncounterScreenDisplay)),
);
