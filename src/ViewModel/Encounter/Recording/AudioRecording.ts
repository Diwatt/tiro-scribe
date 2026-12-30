import { computed, type Observable, type ObservableComputed, observable } from '@legendapp/state';
import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
import { RecorderState } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Event } from '@/Core/Event';
import { RecordingPermissionException } from '@/Exception';
import { EncounterRecorder } from '@/Service/EncounterRecorder';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';
import { VoiceLevelTracker } from './VoiceLevelTracker';

dayjs.extend(duration);

/**
 * AudioRecording: State class (ViewModel) for audio recording.
 *
 * Follows MVVM pattern:
 * - Delegates business logic to EncounterRecorder service
 * - Exposes observable state for UI components
 * - Methods are thin wrappers: call service → update observables
 * - No business logic, validation, or error handling (handled by service)
 * - Duration ticker managed here for UI reactivity only
 */

export class AudioRecording {
    private static readonly DURATION_TICK_MS = 100;

    public readonly state: Observable<RecorderState> = observable(RecorderState.Inactive);
    public readonly filePath: Observable<string | null> = observable(null);
    public readonly durationMs: Observable<number> = observable(0);
    public readonly encounterUuid: Observable<string | null> = observable(null);
    public readonly isPaused: Observable<boolean> = observable(false);
    /** True when the platform refused the microphone: the screen offers the system settings link. */
    public readonly isPermissionDenied: Observable<boolean> = observable(false);
    /** Stable microphone reading shown by the recording circles. */
    public readonly voiceLevel: Observable<VoiceLevel> = observable(VoiceLevel.Unavailable);
    /** 0-to-1 disc motion target emitted at the level cadence, about 30 Hz. */
    public readonly voiceMotion: Event<number> = new Event<number>();

    public readonly isRecording$: ObservableComputed<boolean>;
    public readonly formattedDuration$: ObservableComputed<string>;
    public readonly isSessionOpen$: ObservableComputed<boolean>;

    private durationIntervalId: ReturnType<typeof setInterval> | null = null;
    private recordingStartTime: number | null = null;
    private accumulatedDuration = 0;
    private lastEmittedMotionRatio: number | null = null;
    private readonly voiceLevelTracker = new VoiceLevelTracker();

    public constructor(
        private readonly recorder: EncounterRecorder,
        private readonly logger: AppLogger,
    ) {
        this.recorder.onVoiceLevel((levelDbfs) => this.acceptVoiceLevel(levelDbfs));
        this.isRecording$ = computed(() => {
            return this.state.get() === RecorderState.Recording;
        });

        this.formattedDuration$ = computed(() => {
            return AudioRecording.formatDuration(this.durationMs.get());
        });

        // True while the native capture session is open (recording or paused): the signal the screen
        // uses to close a session left open by a system-gesture dismissal instead of leaking it orphaned.
        this.isSessionOpen$ = computed(() => {
            const state = this.state.get();
            return state === RecorderState.Recording || state === RecorderState.Paused || this.isPaused.get();
        });
    }

    public get isPaused$(): ObservableComputed<boolean> {
        return computed(() => this.isPaused.get());
    }

    public get encounterUuid$(): ObservableComputed<string | null> {
        return computed(() => this.encounterUuid.get());
    }

    public async start(patientId?: string): Promise<void> {
        this.logger.debug('▶️ [AudioRecording] start called');
        this.isPermissionDenied.set(false);
        this.resetVoiceLevel();

        try {
            const encounterUuid = await this.recorder.start(patientId);
            this.encounterUuid.set(encounterUuid);
            this.state.set(RecorderState.Recording);

            const filePath = await this.recorder.getFilePath();
            this.filePath.set(filePath);

            this.startDurationTicker();

            this.logger.debug('🎙️ [AudioRecording] Recording started', {
                encounterUuid,
                filePath,
            });
        } catch (error: unknown) {
            if (error instanceof RecordingPermissionException) {
                this.isPermissionDenied.set(true);
            }
            this.logger.error('❌ [AudioRecording] Failed to start recording', {
                error: this.serializeError(error),
            });
            // Don't re-throw - let State layer handle errors gracefully
            // View layer should not need to catch errors
        }
    }

    public async pause(): Promise<void> {
        if (this.state.get() !== RecorderState.Recording) {
            this.logger.warn('⚠️ [AudioRecording] Cannot pause: not recording');
            return;
        }

        this.logger.debug('⏸️ [AudioRecording] pause called');

        try {
            await this.recorder.pause();
            this.stopDurationTicker();
            this.isPaused.set(true);
            this.publishVoiceLevel(this.voiceLevelTracker.setPaused(true));
            this.emitVoiceMotion(0);

            this.logger.debug('📝 [AudioRecording] Recording paused', {
                durationMs: this.durationMs.get(),
            });
        } catch (error: unknown) {
            this.logger.error('❌ [AudioRecording] Failed to pause recording', {
                error: this.serializeError(error),
            });
            // Don't re-throw - let State layer handle errors gracefully
        }
    }

    public async resume(): Promise<void> {
        if (!this.isPaused.get()) {
            this.logger.warn('⚠️ [AudioRecording] Cannot resume: not paused');
            return;
        }

        this.logger.debug('▶️ [AudioRecording] resume called');

        try {
            const filePath = await this.recorder.resume();
            this.filePath.set(filePath);
            this.isPaused.set(false);
            this.publishVoiceLevel(this.voiceLevelTracker.setPaused(false));
            this.emitVoiceMotion(0);

            this.startDurationTicker();

            this.logger.debug('🎙️ [AudioRecording] Recording resumed', {
                filePath,
            });
        } catch (error: unknown) {
            this.logger.error('❌ [AudioRecording] Failed to resume recording', {
                error: this.serializeError(error),
            });
            // Don't re-throw - let State layer handle errors gracefully
        }
    }

    public async stop(): Promise<string | null> {
        this.logger.debug('⏹️ [AudioRecording] stop called');

        try {
            this.stopDurationTicker();

            const finalDuration = this.durationMs.get();
            const filePath = await this.recorder.stop();

            this.state.set(RecorderState.Stopped);
            this.isPaused.set(false);
            this.filePath.set(filePath);
            this.durationMs.set(0);
            this.accumulatedDuration = 0;
            this.resetVoiceLevel();

            this.logger.debug('📝 [AudioRecording] Recording stopped', {
                filePath,
                durationMs: finalDuration,
            });

            return filePath;
        } catch (error: unknown) {
            this.logger.error('❌ [AudioRecording] Failed to stop recording', {
                error: this.serializeError(error),
            });
            // Handle NoActiveRecordingException gracefully - recording may already be stopped
            // Don't re-throw - let State layer handle errors gracefully
            this.state.set(RecorderState.Stopped);
            this.isPaused.set(false);
            this.stopDurationTicker();
            this.resetVoiceLevel();
            return this.filePath.get();
        }
    }

    public cleanup(): void {
        this.logger.debug('🔴 [AudioRecording] cleanup called');
        this.stopDurationTicker();
        this.recorder.cleanup();

        this.state.set(RecorderState.Inactive);
        this.filePath.set(null);
        this.durationMs.set(0);
        this.encounterUuid.set(null);
        this.isPaused.set(false);
        this.isPermissionDenied.set(false);
        this.accumulatedDuration = 0;
        this.resetVoiceLevel();
    }

    private acceptVoiceLevel(levelDbfs: number): void {
        if (this.state.get() !== RecorderState.Recording || this.isPaused.get()) {
            return;
        }
        this.publishVoiceLevel(this.voiceLevelTracker.accept(levelDbfs, Date.now()));
        this.emitVoiceMotion(this.voiceLevelTracker.getMotionRatio());
    }

    private emitVoiceMotion(ratio: number): void {
        if (this.lastEmittedMotionRatio === ratio) {
            return;
        }
        this.lastEmittedMotionRatio = ratio;
        this.voiceMotion.emit(ratio);
    }

    private publishVoiceLevel(level: VoiceLevel): void {
        if (this.voiceLevel.get() !== level) {
            this.voiceLevel.set(level);
        }
    }

    private resetVoiceLevel(): void {
        this.voiceLevelTracker.reset();
        this.voiceLevel.set(VoiceLevel.Unavailable);
        this.lastEmittedMotionRatio = null;
        this.emitVoiceMotion(0);
    }

    private static formatDuration(durationMs: number): string {
        const dur = dayjs.duration(durationMs);
        const hours = dur.hours();

        if (hours > 0) {
            return dur.format('HH:mm:ss');
        }
        return dur.format('mm:ss');
    }

    private startDurationTicker(): void {
        this.stopDurationTicker();
        this.accumulatedDuration = this.durationMs.get();
        this.recordingStartTime = Date.now();
        this.durationIntervalId = setInterval(() => {
            if (this.recordingStartTime !== null) {
                const currentRecordingDuration = Date.now() - this.recordingStartTime;
                this.durationMs.set(this.accumulatedDuration + currentRecordingDuration);
            }
        }, AudioRecording.DURATION_TICK_MS);
    }

    private stopDurationTicker(): void {
        if (this.durationIntervalId !== null) {
            clearInterval(this.durationIntervalId);
            this.durationIntervalId = null;
        }
        if (this.recordingStartTime !== null) {
            const currentRecordingDuration = Date.now() - this.recordingStartTime;
            this.durationMs.set(this.accumulatedDuration + currentRecordingDuration);
            this.recordingStartTime = null;
        }
    }

    private serializeError(error: unknown): string {
        if (error instanceof Error) {
            return error.message;
        }

        if (typeof error === 'object' && error !== null) {
            const errorObj = error as Record<string, unknown>;
            if ('code' in errorObj && 'message' in errorObj) {
                return `Code: ${errorObj.code}, Message: ${errorObj.message}`;
            }
            return JSON.stringify(error);
        }

        return String(error);
    }
}

Container.register(
    AudioRecording,
    () => new AudioRecording(Container.get(EncounterRecorder), Container.get(AppLogger)),
);

/**
 * React hook for accessing the AudioRecording singleton.
 * Components should use this hook to access the audio recording state and methods.
 *
 * @returns The shared AudioRecording instance
 *
 * @example
 * ```tsx
 * const audioRecording = useAudioRecording();
 * const isRecording = audioRecording.isRecording;
 *
 * const handleStart = () => audioRecording.start();
 * ```
 */
export function useAudioRecording(): AudioRecording {
    return Container.get(AudioRecording);
}
