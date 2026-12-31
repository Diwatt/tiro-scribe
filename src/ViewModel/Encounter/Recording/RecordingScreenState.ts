import { computed, type Observable, type ObservableComputed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import type { Event } from '@/Core/Event';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import { type Clock, SystemClock } from '@/Pipeline';
import { DeviceSettingsOpener } from '@/Service/DeviceSettingsOpener';
import type { VoiceLevelView } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelView';
import { VoiceLevelFormatter } from '@/ViewModel/Encounter/Recording/VoiceLevelFormatter';
import { ModelInstallState } from '@/ViewModel/Model/ModelInstallState';
import type { RecordingReadiness } from '@/ViewModel/Model/RecordingReadiness';
import { AudioRecordingState } from './AudioRecordingState';
import { AutoStartDecision } from './AutoStartDecision';

/** RecordingScreenState - ViewModel of the recording screen: the auto-start
 * decision, pause/stop actions, the time range shown after the capture and the
 * recording gate that sends the screen to the models page. */
export class RecordingScreenState {
    public readonly elapsed$: ObservableComputed<string>;
    public readonly error$: ObservableComputed<string | null>;
    public readonly isPaused$: ObservableComputed<boolean>;
    public readonly startedAt$: Observable<string> = observable('');
    public readonly voiceLevel$: ObservableComputed<VoiceLevelView>;
    public readonly voiceMotion: Event<number>;

    private autoStartDecision = new AutoStartDecision();

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly audioRecording: AudioRecordingState,
        private readonly recordingReadiness: RecordingReadiness,
        private readonly voiceLevelFormatter: VoiceLevelFormatter,
        private readonly deviceSettingsOpener: DeviceSettingsOpener,
        private readonly localization: Localization,
        private readonly clock: Clock,
    ) {
        this.elapsed$ = audioRecording.formattedDuration$;
        this.isPaused$ = computed(() => audioRecording.isPaused$.get());
        this.voiceLevel$ = computed(() => voiceLevelFormatter.getView(audioRecording.voiceLevel$.get()));
        this.error$ = computed(() => this.getPermissionError());
        this.voiceMotion = audioRecording.voiceMotion;
    }

    /** Stops a capture whose screen was dismissed without the slide-to-stop. */
    public async closeIfSessionOpen(): Promise<void> {
        if (!this.audioRecording.isSessionOpen$.get()) {
            return;
        }
        this.logger.debug('[RecordingScreenState] Screen dismissed with an open session, stopping the capture');
        await this.audioRecording.stop();
    }

    public async openDeviceSettings(): Promise<void> {
        await this.deviceSettingsOpener.open();
    }

    /** Screen entry: stamps the start time, enforces the recording gate and consumes the auto-start once. */
    public async prepare(autoStartParam: string | undefined, patientIdParam: string | undefined): Promise<void> {
        this.startedAt$.set(this.formatTimeOfDay(this.clock.now()));
        if (this.recordingReadiness.isRecordingBlocked()) {
            this.logger.warn('[RecordingScreenState] recording blocked: models are not installed');
            this.appRouter.replace(RoutePath.MODELS);

            return;
        }
        this.autoStartDecision = new AutoStartDecision();
        const autoStart = autoStartParam === 'true';
        const patientId = typeof patientIdParam === 'string' && patientIdParam.length > 0 ? patientIdParam : undefined;
        if (
            !this.autoStartDecision.shouldStart(
                autoStart,
                this.audioRecording.isRecording$.get(),
                this.audioRecording.isPaused$.get(),
            )
        ) {
            return;
        }
        this.logger.debug('[RecordingScreenState] Auto-starting recording');
        await this.audioRecording.start(patientId);
    }

    /** Ends the capture and opens the saved screen with its duration and time range. */
    public async stop(): Promise<void> {
        const duration = this.audioRecording.formattedDuration$.get();
        const endedAt = this.formatTimeOfDay(this.clock.now());
        await this.audioRecording.stop();
        this.appRouter.replace(RoutePath.ENCOUNTER_SAVED, {
            duration,
            range: `${this.startedAt$.get()} → ${endedAt}`,
        });
    }

    public async togglePause(): Promise<void> {
        if (this.audioRecording.isPaused$.get()) {
            await this.audioRecording.resume();

            return;
        }
        if (this.audioRecording.isRecording$.get()) {
            await this.audioRecording.pause();
        }
    }

    private formatTimeOfDay(timestampMs: number): string {
        return new Date(timestampMs).toLocaleTimeString(this.localization.getLocale(), {
            hour: '2-digit',
            minute: '2-digit',
        });
    }

    private getPermissionError(): string | null {
        if (!this.audioRecording.isPermissionDenied$.get()) {
            return null;
        }

        return this.localization.getLL().recording.permissionDenied();
    }
}

Container.register(
    RecordingScreenState,
    () =>
        new RecordingScreenState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(AudioRecordingState),
            Container.get(ModelInstallState),
            Container.get(VoiceLevelFormatter),
            Container.get(DeviceSettingsOpener),
            Container.get(Localization),
            Container.get(SystemClock),
        ),
);
