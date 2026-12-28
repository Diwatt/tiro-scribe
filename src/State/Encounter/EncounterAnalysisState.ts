import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, QueueItem, Transcription } from '@/Entity';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterNotFoundException } from '@/Exception';
import { Localization } from '@/Localization';
import {
    ActivityPhase,
    EncounterProgress,
    PipelineActivity,
    PipelineLifecycle,
    StepGraph,
    VoiceLabel,
    WaitReason,
} from '@/Pipeline';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import {
    AnalysisStage,
    AnalysisStageBuilder,
    AnalysisStatus,
    AnalysisStatusKind,
    EncounterScreenFormatter,
    PatientFormatter,
    PatientStatus,
    type PatientSummary,
    StageState,
} from '@/ViewData';
import { EncryptedAudioPresence } from '@/Service/EncryptedAudioPresence';
import { ErrorMessage } from '@/Util/ErrorMessage';
import { EncounterAnalysisConfirmation } from './Value/EncounterAnalysisConfirmation';
import { EncounterAnalysisSnapshot } from './Value/EncounterAnalysisSnapshot';
import { PatientListState } from '@/State/Patient/PatientListState';
import type { QueuedEncounterProgress } from '@/State/Queue/Value/QueuedEncounterProgress';
import type { QueueSnapshot } from '@/State/Queue/Value/QueueSnapshot';
import { QueueState } from '@/State/Queue/QueueState';

/**
 * EncounterAnalysisState - the read-only analysis follow-up of one encounter:
 * it reads the encounter, its queue items and transcription, follows the live
 * queue snapshot and the pipeline activity, and rereads after each pass.
 */
export class EncounterAnalysisState {
    private static readonly CHARGING_REASONS: readonly WaitReason[] = [
        WaitReason.BatteryLow,
        WaitReason.BatteryReservedForRecording,
        WaitReason.ChargingRequired,
    ];
    private static readonly COOLING_REASONS: readonly WaitReason[] = [
        WaitReason.ThermalHeadroomLow,
        WaitReason.ThermalLightOrWorse,
        WaitReason.ThermalModerateOrWorse,
        WaitReason.ThermalSevereOrWorse,
    ];

    public readonly snapshot$: Observable<EncounterAnalysisSnapshot> = observable(EncounterAnalysisSnapshot.createLoading());
    public readonly isSelectorOpen: Observable<boolean> = observable(false);
    public readonly query: Observable<string> = observable('');

    private encounterUuid: string | null = null;
    private encounter: Encounter | null = null;
    private queueItems: QueueItem[] = [];
    private progress: EncounterProgress | null = null;
    private transcription: Transcription | null = null;
    private patientRank: number | null = null;
    private patientMemorableLabel: string | null = null;
    private subjectConfirmation: EncounterAnalysisConfirmation | null = null;
    private stopQueueSubscription: (() => void) | null = null;
    private stopActivitySubscription: (() => void) | null = null;
    private stopProcessingSubscription: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly patientRepository: PatientRepository,
        private readonly encounterScreenFormatter: EncounterScreenFormatter,
        private readonly patientFormatter: PatientFormatter,
        private readonly stageBuilder: AnalysisStageBuilder,
        private readonly stepGraph: StepGraph,
        private readonly encryptedAudioPresence: EncryptedAudioPresence,
        private readonly queueState: QueueState,
        private readonly pipelineActivity: PipelineActivity,
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly patientListState: PatientListState,
        private readonly localization: Localization,
    ) {}

    public async assignToPatient(targetPatientId: string): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        try {
            await this.encounterRepository.reassignPatientAndPruneProvisional(encounterUuid, targetPatientId);
            this.closeSelector();
            await this.refresh();
        } catch (error: unknown) {
            const message = ErrorMessage.toString(error);
            this.logger.error('[EncounterAnalysisState] reassignment failed', { encounterUuid, message });
        }
    }

    public async assignToSuggestedPatient(): Promise<void> {
        const closestPatientId = this.subjectConfirmation?.closestPatientId ?? null;
        if (closestPatientId === null) {
            return;
        }
        await this.assignToPatient(closestPatientId);
    }

    public closeSelector(): void {
        this.isSelectorOpen.set(false);
        this.query.set('');
    }

    public async confirmAsNewSubject(): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        try {
            await this.encounterRepository.confirmProvisionalPatient(encounterUuid);
            await this.refresh();
        } catch (error: unknown) {
            const message = ErrorMessage.toString(error);
            this.logger.error('[EncounterAnalysisState] confirmation failed', { encounterUuid, message });
        }
    }

    public dispose(): void {
        this.stopListening();
        this.encounterUuid = null;
        this.encounter = null;
        this.queueItems = [];
        this.progress = null;
        this.transcription = null;
        this.patientRank = null;
        this.patientMemorableLabel = null;
        this.subjectConfirmation = null;
        this.closeSelector();
    }

    public getAssignablePatients(): PatientSummary[] {
        const provisionalPatientId = this.subjectConfirmation?.provisionalPatientId ?? null;
        const query = this.query.get().trim().toLocaleLowerCase();

        return this.patientListState.patients.get().filter(
            (patient) =>
                patient.id !== provisionalPatientId &&
                patient.status !== PatientStatus.NewVoice &&
                (query.length === 0 || patient.name.toLocaleLowerCase().includes(query)),
        );
    }

    public async load(encounterUuid: string): Promise<void> {
        this.dispose();
        this.encounterUuid = encounterUuid;
        this.snapshot$.set(EncounterAnalysisSnapshot.createLoading());
        this.listenForUpdates();
        await this.refresh();
    }

    public async openSelector(): Promise<void> {
        if (this.subjectConfirmation === null) {
            return;
        }
        this.isSelectorOpen.set(true);
        await this.patientListState.load();
    }

    public setQuery(query: string): void {
        this.query.set(query);
    }

    private static getWaitReasonOf(activity: PipelineActivity): WaitReason | null {
        const snapshot = activity.getSnapshot();
        if (snapshot.phase !== ActivityPhase.Waiting || snapshot.wait === null) {
            return null;
        }
        if (snapshot.wait.reason === WaitReason.CooldownPause) {
            return null;
        }

        return snapshot.wait.reason;
    }

    private buildStages(progress: EncounterProgress, runningStep: StepKey | null): AnalysisStage[] {
        return [
            this.stageBuilder.getStageOf(AnalysisStageBuilder.VOICE_STEPS, progress, runningStep, ''),
            this.stageBuilder.getStageOf(AnalysisStageBuilder.TEXT_STEPS, progress, runningStep, ''),
            this.stageBuilder.getStageOf(
                AnalysisStageBuilder.SPEAKER_STEPS,
                progress,
                runningStep,
                this.getSpeakersDetailOf(),
            ),
            this.getAudioDestroyedStageOf(),
            this.getSubjectStageOf(),
            this.getSummaryStageOf(progress, runningStep),
        ];
    }

    private getAudioDestroyedStageOf(): AnalysisStage {
        const analysis = this.translationFunctions().analysis;
        const encounter = this.encounter;
        const isReleased =
            encounter !== null &&
            this.stepGraph.isAudioConsumed(this.queueItems) &&
            !this.encryptedAudioPresence.hasAudioOnDisk(encounter);

        return new AnalysisStage(
            analysis.destroyed(),
            isReleased ? analysis.destroyedDetail() : '',
            isReleased ? StageState.Done : StageState.Todo,
        );
    }

    private getEncounterLabelOf(encounter: Encounter): string {
        return `${this.encounterScreenFormatter.getTitleOf(encounter.getCreatedAt())} · ${this.encounterScreenFormatter.getDurationOf(encounter.getTotalDuration())}`;
    }

    private getQueuedEncounterOf(snapshot: QueueSnapshot, encounterUuid: string): QueuedEncounterProgress | null {
        if (snapshot.running?.encounter.getUuid() === encounterUuid) {
            return snapshot.running;
        }

        return snapshot.waiting.find((entry) => entry.encounter.getUuid() === encounterUuid) ?? null;
    }

    private getSpeakersDetailOf(): string {
        const turns = this.transcription?.getSpeechTurns() ?? [];
        const hasTherapist = turns.some((turn) => turn.speakerLabel === VoiceLabel.THERAPIST);
        const hasPatient = turns.some((turn) => turn.speakerLabel === VoiceLabel.PATIENT);
        if (!hasTherapist || !hasPatient) {
            return '';
        }

        return this.translationFunctions().analysis.speakersDetail();
    }

    private getStatusOf(snapshot: QueueSnapshot, encounterUuid: string): AnalysisStatus | null {
        const isRunning = snapshot.running?.encounter.getUuid() === encounterUuid;
        const isWaiting = snapshot.waiting.some((entry) => entry.encounter.getUuid() === encounterUuid);
        if (!isRunning && !isWaiting) {
            return null;
        }
        const queue = this.translationFunctions().queue;
        const waitReason = EncounterAnalysisState.getWaitReasonOf(this.pipelineActivity);
        const isCharging = this.pipelineActivity.getSnapshot().lastDeviceState?.isCharging ?? false;
        if (snapshot.isWaitingForRetry() || waitReason === WaitReason.ProcessingFailed) {
            return new AnalysisStatus(AnalysisStatusKind.Waiting, queue.retrying(), queue.retryingDetail());
        }
        if (waitReason !== null && EncounterAnalysisState.COOLING_REASONS.includes(waitReason)) {
            return new AnalysisStatus(AnalysisStatusKind.Waiting, queue.coolingDown(), queue.coolingDownDetail());
        }
        if (waitReason !== null && EncounterAnalysisState.CHARGING_REASONS.includes(waitReason) && !isCharging) {
            return new AnalysisStatus(
                AnalysisStatusKind.Waiting,
                queue.waitingForCharge(),
                queue.waitingForChargeDetail(),
            );
        }
        if (waitReason !== null || !isRunning) {
            return new AnalysisStatus(AnalysisStatusKind.Waiting, queue.queued(), queue.queuedDetail());
        }

        return isCharging
            ? new AnalysisStatus(AnalysisStatusKind.Active, queue.charging())
            : new AnalysisStatus(AnalysisStatusKind.Active, queue.activeOnBattery());
    }

    private getSubjectStageOf(): AnalysisStage {
        const analysis = this.translationFunctions().analysis;
        if (this.subjectConfirmation !== null) {
            return new AnalysisStage(analysis.recognition(), analysis.recognitionAsk(), StageState.Ask);
        }
        const patientId = this.encounter?.getPatientId() ?? null;
        if (patientId === null || this.patientRank === null) {
            return new AnalysisStage(analysis.recognition(), '', StageState.Todo);
        }

        return new AnalysisStage(
            analysis.recognition(),
            this.patientFormatter.getDisplayNameOf(this.patientRank, this.patientMemorableLabel),
            StageState.Done,
        );
    }

    private async getSubjectConfirmationOf(
        encounter: Encounter,
        provisionalPatientId: string,
    ): Promise<EncounterAnalysisConfirmation | null> {
        const patient = await this.patientRepository.findOne({ uuid: provisionalPatientId });
        if (patient === null || patient.getIsConfirmed()) {
            return null;
        }
        const patientEncounters = await this.encounterRepository.findByPatient(provisionalPatientId);
        if (patientEncounters.length !== 1) {
            return null;
        }
        const suggestedPatientId = encounter.getSuggestedPatientId();
        if (suggestedPatientId === null || suggestedPatientId === provisionalPatientId) {
            return new EncounterAnalysisConfirmation(provisionalPatientId, null, null);
        }
        const suggestedPatient = await this.patientRepository.findOne({ uuid: suggestedPatientId });
        const suggestedRank = await this.patientRepository.getCreationRankOf(suggestedPatientId);
        if (suggestedPatient === null || !suggestedPatient.getIsConfirmed() || suggestedRank === null) {
            return new EncounterAnalysisConfirmation(provisionalPatientId, null, null);
        }

        return new EncounterAnalysisConfirmation(
            provisionalPatientId,
            suggestedPatientId,
            this.patientFormatter.getDisplayNameOf(suggestedRank, suggestedPatient.getMemorableLabel()),
        );
    }

    private getSummaryStageOf(progress: EncounterProgress, runningStep: StepKey | null): AnalysisStage {
        const analysis = this.translationFunctions().analysis;
        const hasSummaryItem = this.queueItems.some((item) => item.getStep() === StepKey.EncounterSummary);

        return new AnalysisStage(
            analysis.summary(),
            hasSummaryItem ? '' : analysis.summaryDetail(),
            this.stageBuilder.getStageStateOfSteps([StepKey.EncounterSummary], progress, runningStep),
        );
    }

    private listenForUpdates(): void {
        this.stopQueueSubscription = this.queueState.snapshot$.onChange(() => this.publish());
        this.stopActivitySubscription = this.pipelineActivity.subscribe(() => this.publish());
        this.stopProcessingSubscription = this.pipelineLifecycle.onProcessingFinished(() => void this.refresh());
    }

    private publish(): void {
        const encounter = this.encounter;
        const encounterUuid = this.encounterUuid;
        if (encounter === null || encounterUuid === null) {
            return;
        }
        const queueSnapshot = this.queueState.snapshot$.get();
        const queuedEncounter = this.getQueuedEncounterOf(queueSnapshot, encounterUuid);
        const progress = queuedEncounter?.progress ?? this.progress;
        if (progress === null) {
            return;
        }
        const runningStep = queuedEncounter?.runningStep ?? null;
        this.snapshot$.set(
            new EncounterAnalysisSnapshot(
                this.getEncounterLabelOf(encounter),
                this.buildStages(progress, runningStep),
                this.getStatusOf(queueSnapshot, encounterUuid),
                false,
                null,
                this.subjectConfirmation,
            ),
        );
    }

    private async refresh(): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        try {
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter === null) {
                throw new EncounterNotFoundException(encounterUuid);
            }
            const queueItems = await this.queueItemRepository.findByEncounter(encounterUuid);
            const nbPlannedSegments = await this.asrSegmentRepository.countForEncounter(encounterUuid);
            const transcription = await this.encounterRepository.findTranscription(encounter);
            const patientId = encounter.getPatientId();
            const patientRank = patientId === null ? null : await this.patientRepository.getCreationRankOf(patientId);
            const patient = patientId === null ? null : await this.patientRepository.findOne({ uuid: patientId });
            const patientMemorableLabel = patient?.getMemorableLabel() ?? null;
            const subjectConfirmation =
                patientId === null ? null : await this.getSubjectConfirmationOf(encounter, patientId);
            this.encounter = encounter;
            this.queueItems = queueItems;
            this.progress = EncounterProgress.fromQueueItems(
                queueItems,
                encounter.getTotalDuration(),
                nbPlannedSegments,
            );
            this.transcription = transcription;
            this.patientRank = patientRank;
            this.patientMemorableLabel = patientMemorableLabel;
            this.subjectConfirmation = subjectConfirmation;
            this.publish();
        } catch (error: unknown) {
            const message = ErrorMessage.toString(error);
            this.snapshot$.set(new EncounterAnalysisSnapshot('', [], null, false, message));
            this.logger.error('[EncounterAnalysisState] load failed', { encounterUuid, message });
        }
    }

    private stopListening(): void {
        this.stopQueueSubscription?.();
        this.stopQueueSubscription = null;
        this.stopActivitySubscription?.();
        this.stopActivitySubscription = null;
        this.stopProcessingSubscription?.();
        this.stopProcessingSubscription = null;
    }

    private translationFunctions() {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    EncounterAnalysisState,
    () =>
        new EncounterAnalysisState(
            Container.get(AppLogger),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(AsrSegmentRepository),
            Container.get(PatientRepository),
            Container.get(EncounterScreenFormatter),
            Container.get(PatientFormatter),
            Container.get(AnalysisStageBuilder),
            Container.get(StepGraph),
            Container.get(EncryptedAudioPresence),
            Container.get(QueueState),
            Container.get(PipelineActivity),
            Container.get(PipelineLifecycle),
            Container.get(PatientListState),
            Container.get(Localization),
        ),
);
