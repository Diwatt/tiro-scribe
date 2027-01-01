import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import {
    ActivityPhase,
    type EncounterProgress,
    type PipelineActivityReading,
    VoiceLabel,
    WaitReason,
} from '@/Pipeline';
import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { AnalysisStage } from '@/ViewModel/Queue/Value/AnalysisStage';
import { AnalysisStageBuilder } from '@/ViewModel/Queue/AnalysisStageBuilder';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';
import { AnalysisStatusView, AnalysisStatusKind } from '@/ViewModel/Queue/Value/AnalysisStatusView';
import { WaitReasonCategory } from '@/ViewModel/Queue/Value/WaitReasonCategory';
import { WaitReasonClassifier } from '@/ViewModel/Queue/WaitReasonClassifier';
import { AnalysisConfirmation } from './Value/AnalysisConfirmation';
import { AnalysisView } from './Value/AnalysisView';
import type { LoadedAnalysis } from './Value/LoadedAnalysis';

/**
 * AnalysisPresenter - the analysis follow-up screen model: the
 * encounter label, the seven stages, the queue status and the pending
 * confirmation, read from the encounter's analysis facts, the live queue
 * reading and the pipeline activity.
 */
export class AnalysisPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
        private readonly patientFormatter: PatientFormatter,
        private readonly stageBuilder: AnalysisStageBuilder,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().analysis.loadFailed();
    }

    public getView(
        analyzed: LoadedAnalysis,
        queueContent: QueueContent,
        activityReading: PipelineActivityReading,
    ): AnalysisView {
        const encounterUuid = analyzed.encounter.getUuid();
        const queued = this.getQueuedEncounter(queueContent, encounterUuid);
        const progress = queued?.progress ?? analyzed.progress;
        const runningStep = queued?.runningStep ?? null;

        return new AnalysisView(
            this.getEncounterLabel(analyzed),
            this.getStages(analyzed, progress, runningStep),
            this.getStatus(analyzed, queueContent, activityReading),
            this.getConfirmation(analyzed),
            analyzed.readiness.isReadable,
        );
    }

    private static getWaitReason(activityReading: PipelineActivityReading): WaitReason | null {
        if (activityReading.phase !== ActivityPhase.Waiting || activityReading.wait === null) {
            return null;
        }
        if (activityReading.wait.reason === WaitReason.CooldownPause) {
            return null;
        }

        return activityReading.wait.reason;
    }

    private getAudioDestroyedStage(analyzed: LoadedAnalysis): AnalysisStage {
        const analysis = this.localization.getLL().analysis;

        return new AnalysisStage(
            analysis.destroyed(),
            analyzed.isAudioDestroyed ? analysis.destroyedDetail() : analysis.destroyedWaiting(),
            analyzed.isAudioDestroyed ? AnalysisStageStatus.Done : AnalysisStageStatus.Todo,
        );
    }

    private getConfirmation(analyzed: LoadedAnalysis): AnalysisConfirmation | null {
        const confirmation = analyzed.attachedPatient.confirmation;
        if (confirmation === null) {
            return null;
        }

        return new AnalysisConfirmation(
            confirmation.closest === null ? null : this.patientFormatter.getPatientName(confirmation.closest),
        );
    }

    private getEncounterLabel(analyzed: LoadedAnalysis): string {
        return `${this.headingFormatter.getTitle(analyzed.encounter.getCreatedAt())} · ${this.headingFormatter.getDuration(analyzed.encounter.getTotalDuration())}`;
    }

    private getQueuedEncounter(queueContent: QueueContent, encounterUuid: string): QueuedEncounterProgress | null {
        if (queueContent.running?.encounter.getUuid() === encounterUuid) {
            return queueContent.running;
        }

        return queueContent.waiting.find((entry) => entry.encounter.getUuid() === encounterUuid) ?? null;
    }

    /** The running stage and its percent, null between two stages. */
    private getRunningDetail(running: QueuedEncounterProgress | null): string | null {
        const runningStep = running?.runningStep ?? null;
        if (running === null || runningStep === null) {
            return null;
        }
        const steps = AnalysisStageBuilder.STAGE_STEPS.find((stageSteps) => stageSteps.includes(runningStep));
        if (steps === undefined) {
            return null;
        }
        const ratio = this.stageBuilder.getStageRatio(running.progress, steps) ?? 0;

        return this.localization.getLL().queue.runningDetail({
            stage: this.stageBuilder.getStageTitle(runningStep),
            percent: Math.round(ratio * 100),
        });
    }

    private getSpeakersDetail(analyzed: LoadedAnalysis): string {
        const turns = analyzed.transcription?.getSpeechTurns() ?? [];
        const hasTherapist = turns.some((turn) => turn.speakerLabel === VoiceLabel.THERAPIST);
        const hasPatient = turns.some((turn) => turn.speakerLabel === VoiceLabel.PATIENT);
        if (!hasTherapist || !hasPatient) {
            return '';
        }

        return this.localization.getLL().analysis.speakersDetail();
    }

    private getStages(
        analyzed: LoadedAnalysis,
        progress: EncounterProgress,
        runningStep: StepKey | null,
    ): AnalysisStage[] {
        return [
            this.stageBuilder.getStage(AnalysisStageBuilder.VOICE_STEPS, progress, runningStep, ''),
            this.stageBuilder.getStage(AnalysisStageBuilder.TEXT_STEPS, progress, runningStep, ''),
            this.stageBuilder.getStage(
                AnalysisStageBuilder.SPEAKER_STEPS,
                progress,
                runningStep,
                this.getSpeakersDetail(analyzed),
            ),
            this.getVoiceMeasurementStage(progress, runningStep),
            this.getAudioDestroyedStage(analyzed),
            this.getPatientStage(analyzed),
            this.getSummaryStage(analyzed, progress, runningStep),
        ];
    }

    private getStatus(
        analyzed: LoadedAnalysis,
        queueContent: QueueContent,
        activityReading: PipelineActivityReading,
    ): AnalysisStatusView | null {
        const encounterUuid = analyzed.encounter.getUuid();
        const isRunning = queueContent.running?.encounter.getUuid() === encounterUuid;
        const isWaiting = queueContent.waiting.some((entry) => entry.encounter.getUuid() === encounterUuid);
        if (!isRunning && !isWaiting) {
            return null;
        }
        const queue = this.localization.getLL().queue;
        const waitReason = AnalysisPresenter.getWaitReason(activityReading);
        const isCharging = activityReading.lastDeviceState?.isCharging ?? false;
        const category =
            queueContent.isWaitingForRetry() || waitReason === WaitReason.ProcessingFailed
                ? WaitReasonCategory.Retrying
                : WaitReasonClassifier.getCategory(waitReason, isCharging);
        if (category === WaitReasonCategory.Retrying) {
            return new AnalysisStatusView(AnalysisStatusKind.Waiting, queue.retrying(), queue.retryingDetail());
        }
        if (category === WaitReasonCategory.CoolingDown) {
            return new AnalysisStatusView(AnalysisStatusKind.Waiting, queue.coolingDown(), queue.coolingDownDetail());
        }
        if (category === WaitReasonCategory.WaitingForCharge) {
            return new AnalysisStatusView(
                AnalysisStatusKind.Waiting,
                queue.waitingForCharge(),
                queue.waitingForChargeDetail(),
            );
        }
        if (waitReason !== null || !isRunning) {
            return new AnalysisStatusView(AnalysisStatusKind.Waiting, queue.queued(), queue.queuedDetail());
        }
        const runningDetail = this.getRunningDetail(queueContent.running);

        return isCharging
            ? new AnalysisStatusView(AnalysisStatusKind.Active, queue.charging(), runningDetail)
            : new AnalysisStatusView(AnalysisStatusKind.Active, queue.activeOnBattery(), runningDetail);
    }

    private getPatientStage(analyzed: LoadedAnalysis): AnalysisStage {
        const analysis = this.localization.getLL().analysis;
        if (analyzed.attachedPatient.confirmation !== null) {
            return new AnalysisStage(analysis.recognition(), analysis.recognitionAsk(), AnalysisStageStatus.Ask);
        }
        if (analyzed.attachedPatient.patient === null) {
            return new AnalysisStage(analysis.recognition(), '', AnalysisStageStatus.Todo);
        }

        return new AnalysisStage(
            analysis.recognition(),
            this.patientFormatter.getPatientName(analyzed.attachedPatient.patient),
            AnalysisStageStatus.Done,
        );
    }

    private getSummaryStage(
        analyzed: LoadedAnalysis,
        progress: EncounterProgress,
        runningStep: StepKey | null,
    ): AnalysisStage {
        const analysis = this.localization.getLL().analysis;
        const hasSummaryItem = analyzed.queueItems.some((item) => item.getStep() === StepKey.EncounterSummary);

        return new AnalysisStage(
            analysis.summary(),
            hasSummaryItem ? '' : analysis.summaryDetail(),
            this.stageBuilder.getStageStateOfSteps([StepKey.EncounterSummary], progress, runningStep),
        );
    }

    private getVoiceMeasurementStage(progress: EncounterProgress, runningStep: StepKey | null): AnalysisStage {
        const isRunning =
            this.stageBuilder.getStageStateOfSteps(AnalysisStageBuilder.PROSODY_STEPS, progress, runningStep) ===
            AnalysisStageStatus.Running;
        const detail = isRunning ? this.localization.getLL().analysis.voiceMeasurementRunning() : '';

        return this.stageBuilder.getStage(AnalysisStageBuilder.PROSODY_STEPS, progress, runningStep, detail);
    }
}

Container.register(
    AnalysisPresenter,
    () =>
        new AnalysisPresenter(
            Container.get(Localization),
            Container.get(EncounterHeadingFormatter),
            Container.get(PatientFormatter),
            Container.get(AnalysisStageBuilder),
        ),
);
