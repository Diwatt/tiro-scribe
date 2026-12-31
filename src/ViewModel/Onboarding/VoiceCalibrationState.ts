import { observable } from '@legendapp/state';
import { SecureRecorder } from 'secure-recorder';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity/Therapist';
import { type Biocode, ReferenceDistance, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import { Localization } from '@/Localization';
import { MicrophoneRouteKind, MicrophoneRouteReader, VoiceCalibrator } from '@/Service';
import { ErrorMessage } from '@/Exception';
import { EventLoop } from '@/Core/EventLoop';
import { AbstractStepState } from './AbstractStepState';
import { CalibrationStatus } from './Value/CalibrationStatus';
import { SpeakerModelPreparer } from './SpeakerModelPreparer';
import { VoiceCalibrationFormatter } from './VoiceCalibrationFormatter';

export class VoiceCalibrationState extends AbstractStepState {
    public static readonly ROUTE_WATCH_INTERVAL_MS = 1000;

    public readonly calibrationPhase$ = observable<'idle' | 'recording' | 'processing'>('idle');
    /** The capture distance the calibration sequence is currently taking, null when idle. */
    public readonly calibrationDistance$ = observable<ReferenceDistance | null>(null);
    /** True between the close capture and the far one: the derived status
     * shows the step-away invitation before the second tap. */
    public readonly isAwaitingFarCapture$ = observable<boolean>(false);
    public readonly hasPermission$ = observable<boolean>(false);
    public readonly isSpeakerModelDownloading$ = observable<boolean>(false);
    public readonly isSpeakerModelReady$ = observable<boolean>(false);
    public readonly speakerModelProgress$ = observable<number>(0);
    public readonly isCalibrated$ = observable<boolean>(false);
    public readonly microphoneRoute$ = observable<MicrophoneRouteKind>(MicrophoneRouteKind.Unknown);

    private onCalibrationSuccess?: () => void;
    private routeWatchTimer: ReturnType<typeof setInterval> | null = null;

    public constructor(
        logger: AppLogger,
        private readonly localization: Localization,
        private readonly speakerModelPreparer: SpeakerModelPreparer,
        private readonly appConfig: AppConfig,
        private readonly voiceCalibrator: VoiceCalibrator,
        private readonly microphoneRouteReader: MicrophoneRouteReader,
    ) {
        super(logger);
    }

    /**
     * Called by the parent state to provide access to the pending therapist.
     * The state does **not** own the value, merely holds a reference to the provider.
     */
    public setOnCalibrationSuccess(handler: () => void): void {
        this.onCalibrationSuccess = handler;
    }

    /** The first calibration tap: one close capture. The screen then invites
     * the therapist to step away; captureFarVoice completes the enrollment. */
    public async calibrateVoice(therapist: Therapist | null): Promise<void> {
        this.logger.debug('[VoiceCalibrationState] calibrateVoice', {
            hasTherapist: therapist !== null,
            hasPermission: this.hasPermission$.get(),
        });

        if (this.isSpeakerModelDownloading$.get()) {
            return;
        }
        if (!this.hasPermission$.get()) {
            this.logger.error('[VoiceCalibrationState] calibrateVoice called without permission');
            return;
        }

        this.error$.set(undefined);
        this.isCalibrated$.set(false);
        try {
            await this.runAsyncAction(async () => {
                if (therapist === null) {
                    throw new Error('Calibration target missing during calibration');
                }

                const closeBiocode = await this.captureDistance(therapist, ReferenceDistance.Close);
                therapist.setBiocode(closeBiocode.getVector());
                therapist.setBiocodeModelVersion(SpeakerModelContract.MODEL_VERSION);
                this.isAwaitingFarCapture$.set(true);
            });
        } catch (error: unknown) {
            this.isAwaitingFarCapture$.set(false);
            this.logCalibrationFailure(error, therapist);
            this.error$.set(VoiceCalibrationFormatter.getMessage(this.localization, error));
        } finally {
            this.calibrationPhase$.set('idle');
            this.calibrationDistance$.set(null);
        }
    }

    /** The second calibration tap, once the therapist stepped away: the far
     * capture completes the enrollment and moves onboarding forward. */
    public async captureFarVoice(therapist: Therapist | null): Promise<void> {
        if (!this.isAwaitingFarCapture$.get()) {
            return;
        }
        this.logger.debug('[VoiceCalibrationState] captureFarVoice', {
            hasTherapist: therapist !== null,
            hasPermission: this.hasPermission$.get(),
        });

        this.error$.set(undefined);
        try {
            await this.runAsyncAction(async () => {
                if (therapist === null) {
                    throw new Error('Calibration target missing during calibration');
                }

                const farBiocode = await this.captureDistance(therapist, ReferenceDistance.Far);
                therapist.setFarVector(farBiocode.getVector());
                this.isAwaitingFarCapture$.set(false);
                this.onCalibrationSuccess?.();
            });
            this.isCalibrated$.set(true);
        } catch (error: unknown) {
            this.logCalibrationFailure(error, therapist);
            this.error$.set(VoiceCalibrationFormatter.getMessage(this.localization, error));
        } finally {
            this.calibrationPhase$.set('idle');
            this.calibrationDistance$.set(null);
        }
    }

    public async checkPermission(): Promise<void> {
        this.refreshMicrophoneRoute();
        try {
            const granted = await SecureRecorder.hasPermission();
            this.hasPermission$.set(granted);
        } catch (error: unknown) {
            this.logger.error('[VoiceCalibrationState] permission check failed', {
                error: ErrorMessage.describe(error),
            });
            this.hasPermission$.set(false);
        }
    }

    public async requestPermission(): Promise<void> {
        this.refreshMicrophoneRoute();
        try {
            const granted = await SecureRecorder.requestPermission();
            this.hasPermission$.set(granted);
        } catch (error: unknown) {
            this.logger.error('[VoiceCalibrationState] permission request failed', {
                error: ErrorMessage.describe(error),
            });
            this.hasPermission$.set(false);
        }
    }

    /** Downloads the speaker model once; the preparation owns the download
     * mechanics, the flags here feed the onboarding screens only. */
    public async ensureSpeakerModel(): Promise<void> {
        if (this.isSpeakerModelReady$.get()) {
            return;
        }
        this.isSpeakerModelDownloading$.set(true);

        try {
            await this.speakerModelPreparer.prepare((progress) => this.speakerModelProgress$.set(progress));
            this.isSpeakerModelReady$.set(true);
        } finally {
            this.isSpeakerModelDownloading$.set(false);
        }
    }

    /** Derived display status: the engine phase resolved with the capture
     * distance in recording and the far wait between captures; reactive as
     * long as read inside an observer render. */
    public getCalibrationStatus(): CalibrationStatus {
        if (this.isSpeakerModelDownloading$.get()) {
            return CalibrationStatus.Downloading;
        }
        if (!this.hasPermission$.get()) {
            return CalibrationStatus.NeedsPermission;
        }
        if (!this.isBusy$.get()) {
            return this.isAwaitingFarCapture$.get() ? CalibrationStatus.AwaitingFarCapture : CalibrationStatus.Ready;
        }
        if (this.calibrationPhase$.get() !== 'recording') {
            return CalibrationStatus.Processing;
        }

        return this.calibrationDistance$.get() === ReferenceDistance.Far
            ? CalibrationStatus.RecordingFar
            : CalibrationStatus.RecordingClose;
    }

    /** Whether the microphone flow owns the interaction right now: the
     * permission ask, a capture or its embedding compute - the moments a
     * system dialog or the capture must not be overlaid (the onboarding
     * notification card steps aside). */
    public isMicrophoneFlowActive(): boolean {
        const status = this.getCalibrationStatus();

        return (
            status === CalibrationStatus.NeedsPermission ||
            status === CalibrationStatus.RecordingClose ||
            status === CalibrationStatus.RecordingFar ||
            status === CalibrationStatus.Processing
        );
    }

    /** True when the OS reports Bluetooth audio connected: the microphone may
     * be routed to the headset instead of the phone. */
    public isMicrophoneOnBluetooth(): boolean {
        return this.microphoneRoute$.get() === MicrophoneRouteKind.Bluetooth;
    }

    /** Re-reads the audio route; the calibration screens call it on focus. */
    public refreshMicrophoneRoute(): void {
        this.microphoneRoute$.set(this.microphoneRouteReader.read());
    }

    public reset(): void {
        super.reset();
        this.speakerModelPreparer.cancel();
        this.stopMicrophoneRouteWatch();

        this.calibrationPhase$.set('idle');
        this.calibrationDistance$.set(null);
        this.isAwaitingFarCapture$.set(false);
        this.hasPermission$.set(false);
        this.isSpeakerModelDownloading$.set(false);
        this.isSpeakerModelReady$.set(false);
        this.microphoneRoute$.set(MicrophoneRouteKind.Unknown);
        this.speakerModelProgress$.set(0);
        this.isCalibrated$.set(false);
    }

    /** Watches the audio route while the calibration screen is on screen, so
     * a Bluetooth headset plugged or unplugged updates the hint live. */
    public startMicrophoneRouteWatch(): void {
        this.stopMicrophoneRouteWatch();
        this.refreshMicrophoneRoute();
        this.routeWatchTimer = setInterval(
            () => this.refreshMicrophoneRoute(),
            VoiceCalibrationState.ROUTE_WATCH_INTERVAL_MS,
        );
    }

    public stopMicrophoneRouteWatch(): void {
        if (this.routeWatchTimer === null) {
            return;
        }
        clearInterval(this.routeWatchTimer);
        this.routeWatchTimer = null;
    }

    /** The calibration capture for one distance: record, then the raw
     * unit-length embedding; the phases feed the onboarding progress UI. */
    private async captureDistance(therapist: Therapist, distance: ReferenceDistance): Promise<Biocode> {
        this.calibrationDistance$.set(distance);
        this.calibrationPhase$.set('recording');
        this.logger.debug('[VoiceCalibrationState] captureVoiceSample', { therapistUuid: therapist.uuid, distance });
        const pcm = await this.voiceCalibrator.captureVoiceSample(this.appConfig.voiceCalibrationDurationMs);

        this.calibrationPhase$.set('processing');
        // yield to allow UI to update before the compute-heavy biocode step
        await EventLoop.yield();

        this.logger.debug('[VoiceCalibrationState] generateBiocode', { therapistUuid: therapist.uuid, distance });

        return this.voiceCalibrator.generateBiocode(pcm, distance);
    }

    private logCalibrationFailure(error: unknown, therapist: Therapist | null): void {
        this.logger.debug('[VoiceCalibrationState] calibrateVoice failed', {
            error,
            message: ErrorMessage.describe(error),
            stack: error instanceof Error ? error.stack : undefined,
            durationMs: this.appConfig.voiceCalibrationDurationMs,
            therapistUuid: therapist?.uuid,
        });
    }
}

// register voice state with container so only one instance is created
Container.register(VoiceCalibrationState, () => {
    const logger = Container.get(AppLogger);
    const localization = Container.get(Localization);
    const speakerModelPreparer = Container.get(SpeakerModelPreparer);
    const appConfig = Container.get(AppConfig);
    const voiceCalibrator = Container.get(VoiceCalibrator);
    const microphoneRouteReader = Container.get(MicrophoneRouteReader);

    return new VoiceCalibrationState(
        logger,
        localization,
        speakerModelPreparer,
        appConfig,
        voiceCalibrator,
        microphoneRouteReader,
    );
});
