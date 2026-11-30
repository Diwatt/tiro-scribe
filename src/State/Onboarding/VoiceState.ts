import { observable } from '@legendapp/state';
import { SecureRecorder } from 'secure-recorder';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity/Therapist';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { Localization } from '@/Localization';
import { MasterKeyVault } from '@/Security/MasterKeyVault';
import { VoiceCalibrator } from '@/Service';
import { GlobalActivityStatus } from '@/State/GlobalActivityStatus';
import { ErrorMessage } from '@/Util/ErrorMessage';
import { EventLoop } from '@/Util/EventLoop';
import { AbstractState } from './AbstractState';
import { CalibrationStatus } from './CalibrationStatus';
import type { PendingTherapistProvider } from './OnboardingStep';
import { SpeakerModelPreparation } from './SpeakerModelPreparation';
import { VoiceCalibrationWording } from './VoiceCalibrationWording';

export class VoiceState extends AbstractState {
    public readonly calibrationPhase = observable<'idle' | 'recording' | 'processing'>('idle');
    public readonly hasPermission = observable<boolean>(false);
    public readonly isSpeakerModelDownloading = observable<boolean>(false);
    public readonly isSpeakerModelReady = observable<boolean>(false);
    public readonly speakerModelProgress = observable<number>(0);
    public readonly isCalibrated = observable<boolean>(false);

    private readonly speakerModelPreparation: SpeakerModelPreparation;
    private pendingTherapistProvider: PendingTherapistProvider | null = null;
    private onCalibrationSuccess?: () => void;
    private calibrationPersistence: ((therapist: Therapist) => Promise<void> | void) | null = null;

    public constructor(
        logger: AppLogger,
        private readonly localization: Localization,
        inferenceModelDownloader: Downloader,
        globalActivityStatus: GlobalActivityStatus,
        private readonly masterKeyVault: MasterKeyVault,
        private readonly appConfig: AppConfig,
        private readonly voiceCalibrator: VoiceCalibrator,
    ) {
        super(logger);
        this.speakerModelPreparation = new SpeakerModelPreparation(
            inferenceModelDownloader,
            globalActivityStatus,
            localization,
            logger,
        );
    }

    /**
     * Called by the parent state to provide access to the pending therapist.
     * The state does **not** own the value, merely holds a reference to the provider.
     */
    public setPendingTherapistProvider(provider: PendingTherapistProvider): void {
        this.pendingTherapistProvider = provider;
    }

    public setOnCalibrationSuccess(handler: () => void): void {
        this.onCalibrationSuccess = handler;
    }

    /** Settings reuse: persists the calibrated row immediately. Onboarding
     * keeps its own end-of-flow persistence and never sets this. */
    public setCalibrationPersistence(persistence: ((therapist: Therapist) => Promise<void> | void) | null): void {
        this.calibrationPersistence = persistence;
    }

    public async calibrateVoice(): Promise<void> {
        this.logger.debug('[VoiceState] calibrateVoice', {
            hasPendingTherapist: this.pendingTherapistProvider?.getPendingTherapist() != null,
            hasPermission: this.hasPermission.get(),
        });

        if (this.isSpeakerModelDownloading.get()) {
            return;
        }
        if (!this.hasPermission.get()) {
            this.logger.error('[VoiceState] calibrateVoice called without permission');
            return;
        }

        this.error.set(undefined);
        this.isCalibrated.set(false);
        try {
            await this.runAsyncAction(async () => {
                const therapist = this.pendingTherapistProvider?.getPendingTherapist();
                if (!therapist) {
                    throw new Error('Pending therapist missing during calibration');
                }

                await this.calibrate(therapist);
                this.onCalibrationSuccess?.();
            });
            this.isCalibrated.set(true);
        } catch (error: unknown) {
            this.logCalibrationFailure(error);
            this.error.set(VoiceCalibrationWording.messageOf(this.localization, error));
        } finally {
            this.calibrationPhase.set('idle');
        }
    }

    public async checkPermission(): Promise<void> {
        try {
            const granted = await SecureRecorder.hasPermission();
            this.hasPermission.set(granted);
        } catch (error: unknown) {
            this.logger.error('[VoiceState] permission check failed', {
                error: error instanceof Error ? error.message : String(error),
            });
            this.hasPermission.set(false);
        }
    }

    public async requestPermission(): Promise<void> {
        try {
            const granted = await SecureRecorder.requestPermission();
            this.hasPermission.set(granted);
        } catch (error: unknown) {
            this.logger.error('[VoiceState] permission request failed', {
                error: error instanceof Error ? error.message : String(error),
            });
            this.hasPermission.set(false);
        }
    }

    /** Downloads the speaker model once; the preparation owns the download
     * mechanics, the flags here feed the onboarding screens only. */
    public async ensureSpeakerModel(): Promise<void> {
        if (this.isSpeakerModelReady.get()) {
            return;
        }
        this.isSpeakerModelDownloading.set(true);

        try {
            await this.speakerModelPreparation.prepare((progress) => this.speakerModelProgress.set(progress));
            this.isSpeakerModelReady.set(true);
        } finally {
            this.isSpeakerModelDownloading.set(false);
        }
    }

    /** Derived display status; reactive as long as read inside an observer render. */
    public getCalibrationStatus(): CalibrationStatus {
        if (this.isSpeakerModelDownloading.get()) {
            return CalibrationStatus.Downloading;
        }
        if (!this.hasPermission.get()) {
            return CalibrationStatus.NeedsPermission;
        }
        if (!this.isBusy.get()) {
            return CalibrationStatus.Ready;
        }

        return this.calibrationPhase.get() === 'recording'
            ? CalibrationStatus.Recording
            : CalibrationStatus.Processing;
    }

    public reset(): void {
        super.reset();
        this.speakerModelPreparation.cancel();

        this.calibrationPhase.set('idle');
        this.hasPermission.set(false);
        this.isSpeakerModelDownloading.set(false);
        this.isSpeakerModelReady.set(false);
        this.speakerModelProgress.set(0);
        this.isCalibrated.set(false);
    }

    /** The calibration sequence itself: vault key, voice capture, projected
     * biocode; the phases feed the onboarding progress UI. */
    private async calibrate(therapist: Therapist): Promise<void> {
        this.logger.debug('[VoiceState] masterKeyVault load', { therapistUuid: therapist.uuid });
        const masterKey = await this.masterKeyVault.load(therapist.uuid);

        this.calibrationPhase.set('recording');
        this.logger.debug('[VoiceState] captureVoiceSample', { therapistUuid: therapist.uuid });
        const pcm = await this.voiceCalibrator.captureVoiceSample(this.appConfig.voiceCalibrationDurationMs);

        this.calibrationPhase.set('processing');
        // yield to allow UI to update before the compute-heavy biocode step
        await EventLoop.yield();

        this.logger.debug('[VoiceState] generateBiocode', { therapistUuid: therapist.uuid });
        const biocode = await this.voiceCalibrator.generateBiocode(masterKey, pcm);
        therapist.biocode = biocode.projectedVector;
        await this.calibrationPersistence?.(therapist);
    }

    private logCalibrationFailure(error: unknown): void {
        this.logger.debug('[VoiceState] calibrateVoice failed', {
            error,
            message: ErrorMessage.toString(error),
            stack: error instanceof Error ? error.stack : undefined,
            durationMs: this.appConfig.voiceCalibrationDurationMs,
            therapistUuid: this.pendingTherapistProvider?.getPendingTherapist()?.uuid,
        });
    }
}

// register voice state with container so only one instance is created
Container.register(VoiceState, () => {
    const logger = Container.get(AppLogger);
    const localization = Container.get(Localization);
    const downloader = Container.get(Downloader);
    const globalActivityStatus = Container.get(GlobalActivityStatus);
    const masterKeyVault = Container.get(MasterKeyVault);
    const appConfig = Container.get(AppConfig);
    const voiceCalibrator = Container.get(VoiceCalibrator);

    return new VoiceState(
        logger,
        localization,
        downloader,
        globalActivityStatus,
        masterKeyVault,
        appConfig,
        voiceCalibrator,
    );
});
