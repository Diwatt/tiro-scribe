import type { ObservableComputed } from '@legendapp/state';
import { computed } from '@legendapp/state';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity';
import { TherapistRepository } from '@/Repository';
import { VoiceCalibrationState } from '@/ViewModel/Onboarding/VoiceCalibrationState';
import { VoiceSettingsPresenter } from './VoiceSettingsPresenter';
import type { VoiceSettingsView } from './Value/VoiceSettingsView';

/**
 * VoiceSettingsState - the recalibration flow of the settings page: drives the
 * shared VoiceCalibrationState against the persisted therapist row and persists the
 * recalibrated row right away (onboarding commits its own row at end of flow).
 */
export class VoiceSettingsState {
    public readonly view$: ObservableComputed<VoiceSettingsView>;

    private target: Therapist | null = null;

    public constructor(
        private readonly voiceState: VoiceCalibrationState,
        private readonly therapistRepository: TherapistRepository,
        private readonly appRouter: AppRouter,
        presenter: VoiceSettingsPresenter,
    ) {
        this.view$ = computed(() =>
            presenter.getView(
                voiceState.getCalibrationStatus(),
                voiceState.speakerModelProgress$.get(),
                voiceState.isCalibrated$.get(),
                voiceState.isMicrophoneOnBluetooth(),
                voiceState.error$.get(),
            ),
        );
    }

    /** The second tap of the recalibration flow: the far capture, then persist. */
    public async captureFarVoice(): Promise<void> {
        await this.voiceState.captureFarVoice(this.target);
        await this.persistWhenCalibrated();
    }

    public goBack(): void {
        this.appRouter.back();
    }

    /** Focus preparation: permission check, the current row as the calibration
     * target, speaker model warm-up. */
    public async prepare(): Promise<void> {
        await this.voiceState.checkPermission();
        this.target = await this.therapistRepository.findCurrent();
        this.voiceState.ensureSpeakerModel().catch(() => {
            // the voice state surfaces the download failure on the global activity bar
        });
    }

    /** Calibrates the close capture, then persists the recalibrated row once
     * both distances are done; a failed calibration is surfaced on the voice
     * state error and never persisted. */
    public async recalibrate(): Promise<void> {
        await this.voiceState.calibrateVoice(this.target);
        await this.persistWhenCalibrated();
    }

    public async requestPermission(): Promise<void> {
        await this.voiceState.requestPermission();
    }

    /** The recalibrate button: the far capture once the close capture waits for it, the close capture otherwise. */
    public async start(): Promise<void> {
        if (this.voiceState.isAwaitingFarCapture$.get()) {
            await this.captureFarVoice();

            return;
        }
        await this.recalibrate();
    }

    /** Watches the microphone route while the settings voice page is on screen. */
    public startMicrophoneRouteWatch(): void {
        this.voiceState.startMicrophoneRouteWatch();
    }

    public stopMicrophoneRouteWatch(): void {
        this.voiceState.stopMicrophoneRouteWatch();
    }

    private async persistWhenCalibrated(): Promise<void> {
        if (!this.voiceState.isCalibrated$.get() || this.target === null) {
            return;
        }
        await this.therapistRepository.persist(this.target);
    }
}

Container.register(
    VoiceSettingsState,
    () =>
        new VoiceSettingsState(
            Container.get(VoiceCalibrationState),
            Container.get(TherapistRepository),
            Container.get(AppRouter),
            Container.get(VoiceSettingsPresenter),
        ),
);
