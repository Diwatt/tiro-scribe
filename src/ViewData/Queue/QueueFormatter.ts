import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { type EncounterProgress, WaitReason } from '@/Pipeline';
import type { QueuedEncounterProgress } from '@/State/Queue/Value/QueuedEncounterProgress';
import type { QueueSnapshot } from '@/State/Queue/Value/QueueSnapshot';
import { EncounterScreenFormatter } from '../Encounter/EncounterScreenFormatter';
import { AnalysisStageBuilder } from './AnalysisStageBuilder';
import { QueuedEncounter } from './QueuedEncounter';
import { QueueStatus, QueueStatusKind } from './QueueStatus';
import { RunningEncounter } from './RunningEncounter';

/**
 * QueueFormatter – the transcription queue's presentation: it translates the
 * queued encounters and their step progress into the home tile and the
 * queue screen models. The pipeline steps fold into the stages the
 * therapist reads: voice detection and its segment plan read as one stage.
 */
export class QueueFormatter {
    public static readonly CHARGER_REASONS: readonly WaitReason[] = [
        WaitReason.BatteryLow,
        WaitReason.BatteryReservedForRecording,
        WaitReason.ChargingRequired,
    ];
    public static readonly COOLING_REASONS: readonly WaitReason[] = [
        WaitReason.ThermalHeadroomLow,
        WaitReason.ThermalLightOrWorse,
        WaitReason.ThermalModerateOrWorse,
        WaitReason.ThermalSevereOrWorse,
    ];

    /** The stages in pipeline order, each one the steps it folds. */
    public static readonly STAGE_STEPS: ReadonlyArray<readonly StepKey[]> = AnalysisStageBuilder.STAGE_STEPS;

    public constructor(
        private readonly localization: Localization,
        private readonly encounterScreenFormatter: EncounterScreenFormatter,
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
        const runningStageSteps = QueueFormatter.STAGE_STEPS.find(
            (steps) => queuedEncounter.runningStep !== null && steps.includes(queuedEncounter.runningStep),
        );

        return RunningEncounter.create(
            this.encounterScreenFormatter.getTitleOf(queuedEncounter.encounter.getCreatedAt()),
            this.encounterScreenFormatter.getDurationOf(queuedEncounter.encounter.getTotalDuration()),
            stages,
            runningStageSteps === undefined
                ? 0
                : (this.stageBuilder.getStageRatioOf(queuedEncounter.progress, runningStageSteps) ?? 0),
        );
    }

    /** The home running tile's title: a held queue reads as paused whatever the
     * stage, so the tile never promises progress while the worker waits. */
    public getRunningTitleOf(snapshot: QueueSnapshot, isCharging: boolean): string | null {
        if (snapshot.running === null) {
            return null;
        }
        const home = this.translationFunctions().homeScreen;
        const percent = snapshot.running.progress.getPercent();
        const status = this.getStatusOf(snapshot, isCharging);
        if (status === null || status.isActive()) {
            return home.running({ percent });
        }

        return home.paused({ percent });
    }

    /** Why the queue runs or holds, null when it is empty. */
    public getStatusOf(snapshot: QueueSnapshot, isCharging: boolean): QueueStatus | null {
        if (snapshot.getNbQueuedEncounters() === 0) {
            return null;
        }
        const queue = this.translationFunctions().queue;
        if (snapshot.isWaitingForRetry()) {
            return new QueueStatus(QueueStatusKind.Retrying, queue.retrying(), queue.retryingDetail());
        }
        if (snapshot.waitReason !== null && QueueFormatter.COOLING_REASONS.includes(snapshot.waitReason)) {
            return new QueueStatus(QueueStatusKind.CoolingDown, queue.coolingDown(), queue.coolingDownDetail());
        }
        if (snapshot.waitReason !== null && QueueFormatter.CHARGER_REASONS.includes(snapshot.waitReason) && !isCharging) {
            return new QueueStatus(
                QueueStatusKind.WaitingForCharge,
                queue.waitingForCharge(),
                queue.waitingForChargeDetail(),
            );
        }
        if (snapshot.waitReason !== null || snapshot.running === null) {
            return new QueueStatus(QueueStatusKind.Queued, queue.queued(), queue.queuedDetail());
        }

        return isCharging
            ? new QueueStatus(QueueStatusKind.ActiveOnCharge, queue.charging())
            : new QueueStatus(QueueStatusKind.ActiveOnBattery, queue.activeOnBattery());
    }

    public getWaitingEncountersOf(queuedEncounters: readonly QueuedEncounterProgress[]): QueuedEncounter[] {
        const translationFunctions = this.translationFunctions();

        return queuedEncounters.map(
            (queuedEncounter) =>
                new QueuedEncounter(
                    queuedEncounter.encounter.getUuid(),
                    this.encounterScreenFormatter.getTitleOf(queuedEncounter.encounter.getCreatedAt()),
                    `${this.encounterScreenFormatter.getDurationOf(queuedEncounter.encounter.getTotalDuration())} · ${translationFunctions.queue.pending()}`,
                    this.getInterruptedPercentOf(queuedEncounter.progress),
                ),
        );
    }

    /** Only a transcription stopped midway reads as interrupted: the voice pass
     * may already be whole on an encounter that never started its text. */
    private getInterruptedPercentOf(progress: EncounterProgress): number | null {
        const transcriptionRatio = progress.getStepRatio(StepKey.Asr) ?? 0;

        return transcriptionRatio > 0 && transcriptionRatio < 1 ? progress.getPercent() : null;
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    QueueFormatter,
    () =>
        new QueueFormatter(
            Container.get(Localization),
            Container.get(EncounterScreenFormatter),
            Container.get(AnalysisStageBuilder),
        ),
);
