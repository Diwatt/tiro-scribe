import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import type { EncounterProgress, EncounterReadiness, WaitReason } from '@/Pipeline';
import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { EncounterHeadingFormatter } from '../Wording/EncounterHeadingFormatter';
import { AnalysisStageBuilder } from './AnalysisStageBuilder';
import type { AnalysisStage } from './Value/AnalysisStage';
import { AnalysisStageStatus } from './Value/AnalysisStageStatus';
import { QueuedEncounterView } from './Value/QueuedEncounterView';
import { QueueBannerView, QueueStatusKind } from './Value/QueueBannerView';
import { RunningEncounterView } from './Value/RunningEncounterView';
import { WaitReasonCategory } from './Value/WaitReasonCategory';
import { WaitReasonClassifier } from './WaitReasonClassifier';

/**
 * QueueFormatter – the transcription queue's presentation: it translates the
 * queued encounters and their step progress into the home tile and the
 * queue screen models. The pipeline steps fold into the stages the
 * therapist reads: voice detection and its segment plan read as one stage.
 */
export class QueueFormatter {
    public static readonly CHARGER_REASONS: readonly WaitReason[] = WaitReasonClassifier.CHARGER_REASONS;
    public static readonly COOLING_REASONS: readonly WaitReason[] = WaitReasonClassifier.COOLING_REASONS;

    /** The stages in pipeline order, each one the steps it folds. */
    public static readonly STAGE_STEPS: ReadonlyArray<readonly StepKey[]> = AnalysisStageBuilder.STAGE_STEPS;

    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
        private readonly stageBuilder: AnalysisStageBuilder,
    ) {}

    /** Which encounter the home tile is about: its date and its duration. */
    public getRunningDetail(queuedEncounter: QueuedEncounterProgress): string {
        const encounter = queuedEncounter.encounter;
        const title = this.headingFormatter.getTitle(encounter.getCreatedAt());

        return `${title} · ${this.headingFormatter.getDuration(encounter.getTotalDuration())}`;
    }

    public getRunningEncounter(queuedEncounter: QueuedEncounterProgress, isWaitingForRetry: boolean): RunningEncounterView {
        const stages = this.stageBuilder.getStages(queuedEncounter.progress, queuedEncounter.runningStep);
        const runningStageSteps = QueueFormatter.STAGE_STEPS.find(
            (steps) => queuedEncounter.runningStep !== null && steps.includes(queuedEncounter.runningStep),
        );
        const runningProgress =
            runningStageSteps === undefined
                ? 0
                : (this.stageBuilder.getStageRatio(queuedEncounter.progress, runningStageSteps) ?? 0);
        const readiness = queuedEncounter.readiness;

        return RunningEncounterView.create(
            this.headingFormatter.getTitle(queuedEncounter.encounter.getCreatedAt()),
            this.headingFormatter.getDuration(queuedEncounter.encounter.getTotalDuration()),
            this.getRunningEncounterDetail(stages, runningProgress, isWaitingForRetry),
            stages,
            runningProgress,
            readiness.isReadable,
            readiness.isAnalysisComplete ? null : this.getRemainingLabel(readiness),
        );
    }

    /** The home running tile's title: a held queue reads as paused whatever the
     * stage, so the tile never promises progress while the worker waits. */
    public getRunningTitle(queueContent: QueueContent, isCharging: boolean): string | null {
        if (queueContent.running === null) {
            return null;
        }
        const home = this.localization.getLL().homeScreen;
        const percent = queueContent.running.progress.getPercent();
        const status = this.getStatus(queueContent, isCharging);
        if (status === null || status.isActive()) {
            return home.running({ percent });
        }

        return home.paused({ percent });
    }

    /** Why the queue runs or holds, null when it is empty. */
    public getStatus(queueContent: QueueContent, isCharging: boolean): QueueBannerView | null {
        if (queueContent.getNbQueuedEncounters() === 0) {
            return null;
        }
        const queue = this.localization.getLL().queue;
        const category = WaitReasonClassifier.getCategory(queueContent.waitReason, isCharging);
        if (category === WaitReasonCategory.Retrying) {
            return new QueueBannerView(QueueStatusKind.Retrying, queue.retrying(), queue.retryingDetail());
        }
        if (category === WaitReasonCategory.CoolingDown) {
            return new QueueBannerView(QueueStatusKind.CoolingDown, queue.coolingDown(), queue.coolingDownDetail());
        }
        if (category === WaitReasonCategory.WaitingForCharge) {
            return new QueueBannerView(
                QueueStatusKind.WaitingForCharge,
                queue.waitingForCharge(),
                queue.waitingForChargeDetail(),
            );
        }
        if (queueContent.waitReason !== null || queueContent.running === null) {
            return new QueueBannerView(QueueStatusKind.Queued, queue.queued(), queue.queuedDetail());
        }

        return isCharging
            ? new QueueBannerView(QueueStatusKind.ActiveOnCharge, queue.charging())
            : new QueueBannerView(QueueStatusKind.ActiveOnBattery, queue.activeOnBattery());
    }

    public getWaitingEncounters(queuedEncounters: readonly QueuedEncounterProgress[]): QueuedEncounterView[] {
        return queuedEncounters.map(
            (queuedEncounter) =>
                new QueuedEncounterView(
                    queuedEncounter.encounter.getUuid(),
                    this.headingFormatter.getTitle(queuedEncounter.encounter.getCreatedAt()),
                    this.getWaitingDetail(
                        this.headingFormatter.getDuration(queuedEncounter.encounter.getTotalDuration()),
                        queuedEncounter.readiness,
                    ),
                    this.getInterruptedPercent(queuedEncounter.progress),
                    queuedEncounter.readiness.isReadable,
                ),
        );
    }

    /** The running card's detail line: the retry wording inside a failed-pass
     * backoff, the running stage and its percent, or the resume wording. */
    private getRunningEncounterDetail(
        stages: readonly AnalysisStage[],
        runningProgress: number,
        isWaitingForRetry: boolean,
    ): string {
        const queue = this.localization.getLL().queue;
        if (isWaitingForRetry) {
            return queue.retryWait();
        }
        const runningStage = stages.find((stage) => stage.state === AnalysisStageStatus.Running);
        if (runningStage === undefined) {
            return queue.resumes();
        }

        return queue.runningDetail({ stage: runningStage.title, percent: Math.round(runningProgress * 100) });
    }

    /** A readable waiting encounter says what remains instead of a plain pending;
     * the other ones still wait for their text. */
    private getWaitingDetail(duration: string, readiness: EncounterReadiness): string {
        const queue = this.localization.getLL().queue;
        if (!readiness.isReadable) {
            return `${duration} · ${queue.pending()}`;
        }
        if (readiness.isAnalysisComplete) {
            return `${duration} · ${queue.readableInline()}`;
        }

        return `${duration} · ${queue.readableInline()}, ${this.getRemainingLabel(readiness)}`;
    }

    private getRemainingLabel(readiness: EncounterReadiness): string {
        const screen = this.localization.getLL().encounterScreen;
        if (!readiness.isVoiceMeasured && !readiness.isSummaryWritten) {
            return screen.progressRemainingBoth();
        }

        return readiness.isSummaryWritten ? screen.progressRemainingVoice() : screen.progressRemainingSummary();
    }

    /** Only a transcription stopped midway reads as interrupted: the voice pass
     * may already be whole on an encounter that never started its text. */
    private getInterruptedPercent(progress: EncounterProgress): number | null {
        const transcriptionRatio = progress.getStepRatio(StepKey.Asr) ?? 0;

        return transcriptionRatio > 0 && transcriptionRatio < 1 ? progress.getPercent() : null;
    }
}

Container.register(
    QueueFormatter,
    () =>
        new QueueFormatter(
            Container.get(Localization),
            Container.get(EncounterHeadingFormatter),
            Container.get(AnalysisStageBuilder),
        ),
);
