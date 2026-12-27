import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/StepKey';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { QueuedEncounterProgress } from '@/State/QueuedEncounterProgress';
import { AnalysisStageBuilder } from './AnalysisStageBuilder';
import { EncounterScreenDisplay } from '../Encounter/EncounterScreenDisplay';
import { QueuedEncounter } from './QueuedEncounter';
import { RunningEncounter } from './RunningEncounter';

/**
 * QueueDisplay – the transcription queue's presentation: it translates the
 * queued encounters and their step progress into the home tile and the
 * queue screen models. The pipeline steps fold into the stages the
 * therapist reads: voice detection and its segment plan read as one stage.
 */
export class QueueDisplay {
    /** The stages in pipeline order, each one the steps it folds. */
    public static readonly STAGE_STEPS: ReadonlyArray<readonly StepKey[]> = AnalysisStageBuilder.STAGE_STEPS;

    public constructor(
        private readonly localization: Localization,
        private readonly encounterScreenDisplay: EncounterScreenDisplay,
        private readonly stageBuilder: AnalysisStageBuilder,
    ) {}

    /** The stage title of the step the worker runs, the home tile's detail;
     * empty when the encounter is not the running one. */
    public getRunningDetailOf(queuedEncounter: QueuedEncounterProgress): string {
        if (queuedEncounter.runningStep === null) {
            return '';
        }

        return this.stageBuilder.getStageTitleOf(queuedEncounter.runningStep);
    }

    public getRunningEncounterOf(queuedEncounter: QueuedEncounterProgress): RunningEncounter {
        const stages = this.stageBuilder.getStagesOf(queuedEncounter.progress, queuedEncounter.runningStep);
        const runningStageSteps = QueueDisplay.STAGE_STEPS.find(
            (steps) => queuedEncounter.runningStep !== null && steps.includes(queuedEncounter.runningStep),
        );

        return RunningEncounter.create(
            this.encounterScreenDisplay.getTitleOf(queuedEncounter.encounter.getCreatedAt()),
            this.encounterScreenDisplay.getDurationOf(queuedEncounter.encounter.getTotalDuration()),
            stages,
            runningStageSteps === undefined
                ? 0
                : (this.stageBuilder.getStageRatioOf(queuedEncounter.progress, runningStageSteps) ?? 0),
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

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    QueueDisplay,
    () =>
        new QueueDisplay(
            Container.get(Localization),
            Container.get(EncounterScreenDisplay),
            Container.get(AnalysisStageBuilder),
        ),
);
