import { observable } from '@legendapp/state';
import { SecureRecorder } from 'secure-recorder';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { DownloadState } from '@/InferenceModel/Installation/DownloadState';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { Localization } from '@/Localization';
import { MasterKeyVault } from '@/Security/MasterKeyVault';
import { VoiceCalibrator } from '@/Service';
import { ActivityStatus, GlobalActivityStatus } from '@/State/GlobalActivityStatus';
import { ErrorMessage } from '@/Util/ErrorMessage';
import { EventLoop } from '@/Util/EventLoop';
import { AbstractState } from './AbstractState';
import type { PendingTherapistProvider } from './OnboardingStep';
import { VoiceCalibrationWording } from './VoiceCalibrationWording';

export class VoiceState extends AbstractState {
    public readonly calibrationPhase = observable<'idle' | 'recording' | 'processing'>('idle');
    public readonly hasPermission = observable<boolean>(false);
    public readonly isSpeakerModelDownloading = observable<boolean>(false);
    public readonly isSpeakerModelReady = observable<boolean>(false);
    public readonly speakerModelProgress = observable<number>(0);

    private modelDownloadExecutor: ModelDownload | null = null;
    private pendingTherapistProvider: PendingTherapistProvider | null = null;
    private onCalibrationSuccess?: () => void;

    public constructor(
        logger: AppLogger,
        private readonly localization: Localization,
        private readonly inferenceModelDownloader: Downloader,
        private readonly globalActivityStatus: GlobalActivityStatus,
        private readonly masterKeyVault: MasterKeyVault,
        private readonly appConfig: AppConfig,
        private readonly voiceCalibrator: VoiceCalibrator,
    ) {
        super(logger);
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
        try {
            await this.runAsyncAction(async () => {
                const therapist = this.pendingTherapistProvider?.getPendingTherapist();
                if (!therapist) {
                    throw new Error('Pending therapist missing during calibration');
                }

                this.logger.debug('[VoiceState] masterKeyVault load', {
                    therapistUuid: therapist.uuid,
                });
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

                if (typeof this.onCalibrationSuccess === 'function') {
                    this.onCalibrationSuccess();
                }
            });
        } catch (error: unknown) {
            this.logger.debug('[VoiceState] calibrateVoice failed', {
                error,
                message: ErrorMessage.toString(error),
                stack: error instanceof Error ? error.stack : undefined,
                durationMs: this.appConfig.voiceCalibrationDurationMs,
                therapistUuid: this.pendingTherapistProvider?.getPendingTherapist()?.uuid,
            });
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

    public async ensureSpeakerModel(): Promise<void> {
        if (this.isSpeakerModelReady.get()) {
            return;
        }

        const ll = this.localization.getLL();
        const downloader = this.inferenceModelDownloader;

        const existing = await downloader.getLocalPath('speaker_id');
        if (existing) {
            this.isSpeakerModelReady.set(true);
            return;
        }

        try {
            this.isSpeakerModelDownloading.set(true);
            this.globalActivityStatus.setStatus(ActivityStatus.Pending, ll.download.speakerModel());

            const executor = await downloader.download('speaker_id');
            this.modelDownloadExecutor = executor;

            executor.progress$.onChange(({ value: progress }) => {
                this.speakerModelProgress.set(progress);
                const percentage = Math.round(progress);
                const message = `${ll.download.speakerModel()} ${percentage}%`;
                this.globalActivityStatus.setStatus(ActivityStatus.Pending, message);
            });

            const handleStateChange = ({ value: state }: { value: DownloadState }) => {
                if (state === DownloadState.Completed) {
                    this.markSpeakerModelReady(ll);
                } else if (state === DownloadState.Failed || state === DownloadState.Cancelled) {
                    this.markSpeakerModelFailed(ll, executor.getError());
                }
            };

            executor.state$.onChange(handleStateChange);

            const initialState = executor.getState();
            if (initialState === DownloadState.Completed) {
                this.markSpeakerModelReady(ll);
            } else if (initialState === DownloadState.Failed || initialState === DownloadState.Cancelled) {
                this.markSpeakerModelFailed(ll, executor.getError());
            }

            await new Promise<void>((resolve, reject) => {
                executor.state$.onChange(({ value: state }) => {
                    if (state === DownloadState.Completed) {
                        resolve();
                    }
                    if (state === DownloadState.Failed || state === DownloadState.Cancelled) {
                        reject(executor.getError());
                    }
                });
            });
        } catch (err) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            this.logger.error('Speaker model download failed', {
                error: errorMsg,
                errorDetails: err instanceof Error ? err.stack : undefined,
            });
            this.globalActivityStatus.setStatus(ActivityStatus.Error, ll.download.speakerModelError());
            this.isSpeakerModelDownloading.set(false);
            throw err;
        }
    }

    public reset(): void {
        super.reset();

        if (
            this.modelDownloadExecutor &&
            typeof this.modelDownloadExecutor.isDownloading === 'function' &&
            this.modelDownloadExecutor.isDownloading()
        ) {
            if (typeof this.modelDownloadExecutor.cancel === 'function') {
                this.modelDownloadExecutor.cancel();
            }
        }

        this.calibrationPhase.set('idle');
        this.hasPermission.set(false);
        this.isSpeakerModelDownloading.set(false);
        this.isSpeakerModelReady.set(false);
        this.speakerModelProgress.set(0);
        this.modelDownloadExecutor = null;
    }

    private markSpeakerModelReady(ll: ReturnType<Localization['getLL']>): void {
        this.isSpeakerModelReady.set(true);
        this.isSpeakerModelDownloading.set(false);
        this.globalActivityStatus.setStatus(ActivityStatus.Success, ll.download.speakerModelSuccess(), undefined, 3000);
    }

    private markSpeakerModelFailed(ll: ReturnType<Localization['getLL']>, error?: unknown): void {
        this.logger.error('Speaker model download failed', { error });
        this.globalActivityStatus.setStatus(ActivityStatus.Error, ll.download.speakerModelError());
        this.isSpeakerModelDownloading.set(false);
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
