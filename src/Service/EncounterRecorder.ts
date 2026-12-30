import type { SecureRecorder, VoiceLevelEvent } from 'secure-recorder';
import { SecureRecorder as SecureRecorderModule } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Event } from '@/Core/Event';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import type { Therapist } from '@/Entity/Therapist';
import {
    NoActiveRecordingException,
    NoActiveTherapistException,
    RecordingFilePathNotAvailableException,
} from '@/Exception';
import { RecordingPermissionException } from '@/Exception/RecordingPermissionException';
import { ActiveRecordingTracker, LivePcmPump, PipelineLifecycle } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { ErrorMessage } from '@/Exception';

type SecureRecorderFactory = (sessionId: string) => SecureRecorder;

/**
 * EncounterRecorder - Service for managing audio recording sessions.
 *
 * Handles the complete recording lifecycle including:
 * - Permission management
 * - Encounter creation and persistence
 * - SecureRecorder lifecycle (initialize, start, pause, resume, stop)
 * - Encounter status updates
 *
 * All errors use custom exception classes inherited from TiroScribeException.
 */
export class EncounterRecorder {
    private encounter: Encounter | null = null;
    private secureRecorder: SecureRecorder | null = null;
    private therapist: Therapist | null = null;
    private readonly voiceLevelEvent = new Event<number>();

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly therapistRepository: TherapistRepository,
        private readonly secureRecorderFactory: SecureRecorderFactory,
        private readonly recordingStatus: ActiveRecordingTracker,
        private readonly pipeline: PipelineLifecycle,
        private readonly livePcmPump: LivePcmPump,
        private readonly logger: AppLogger,
    ) {}

    public async start(patientId?: string): Promise<string> {
        this.logger.debug('Starting recording');

        await this.ensurePermission();

        // Marked before the capture opens: while the running job finishes,
        // the throttle already refuses to starve the recording. A failed start
        // resets the flag - the lifecycle reacts to the flips itself, the
        // recorder never drives the pipeline directly.
        this.recordingStatus.markRecordingStarted();
        try {
            const therapist = await this.getTherapist();

            // Create encounter in memory first (not persisted yet)
            const encounter = Encounter.create(therapist.getUuid());
            if (patientId !== undefined && patientId.length > 0) {
                encounter.setPatientId(patientId);
            }

            const sessionId = encounter.getSessionId();
            const recorder = this.secureRecorderFactory(sessionId);
            recorder.onlevelchange = (event: VoiceLevelEvent) => this.voiceLevelEvent.emit(event.levelDbfs);

            await recorder.initialize();
            // Prepared before the capture opens: the very first capture sample
            // lands in the live absorber. A failure falls back silently.
            await this.livePcmPump.prepare();
            await recorder.start();

            const filePath = recorder.filePath;
            if (filePath === null) {
                throw new RecordingFilePathNotAvailableException();
            }
            // Add file path to encounter before persisting
            encounter.addEncryptedAudioPath(filePath);

            // Persist encounter once with all initial data
            await this.encounterRepository.persist(encounter);

            await this.livePcmPump.startFor(encounter);

            this.logger.debug('Recording started and encounter persisted', {
                sessionId,
                encounterUuid: encounter.getUuid(),
                therapistId: therapist.getUuid(),
                filePath,
            });

            this.encounter = encounter;
            this.secureRecorder = recorder;

            return encounter.getUuid();
        } catch (error: unknown) {
            this.recordingStatus.markRecordingStopped();
            throw error;
        }
    }

    /** Subscribes to the microphone RMS level in dBFS (~30 Hz). */
    public onVoiceLevel(listener: (levelDbfs: number) => void): () => void {
        return this.voiceLevelEvent.subscribe(listener);
    }

    public async getFilePath(): Promise<string> {
        const encounter = this.getEncounter();
        const paths = encounter.getEncryptedAudioPaths();

        if (paths.length === 0) {
            throw new NoActiveRecordingException();
        }

        // 1 encounter = 1 file, return the single recording path
        return paths[0];
    }

    /** Pauses the recording: the persisted encounter duration is the audio the
     * recording actually carries so far, measured by the native encryption
     * stream - never a caller-provided wall clock. */
    public async pause(): Promise<void> {
        this.logger.debug('Pausing recording');

        if (!this.secureRecorder) {
            throw new NoActiveRecordingException();
        }

        const { measuredDurationMs } = await this.secureRecorder.pause();

        // Pause keeps the file open — 1 encounter = 1 file
        await this.encounterRepository.updateStatus(this.getEncounter(), EncounterStatus.Paused, measuredDurationMs);
    }

    public async resume(): Promise<string> {
        this.logger.debug('Resuming recording');

        if (!this.secureRecorder) {
            throw new NoActiveRecordingException();
        }

        // Resume continues writing to the same file — 1 encounter = 1 file
        const filePath = await this.secureRecorder.resume();

        this.logger.debug('Recording resumed', {
            filePath,
        });

        await this.encounterRepository.updateStatus(this.getEncounter(), EncounterStatus.Recording);

        return filePath;
    }

    /** Stops the recording: the persisted encounter duration is the audio the
     * recording actually carries, measured by the native encryption stream -
     * never a caller-provided wall clock. */
    public async stop(): Promise<string> {
        this.logger.debug('Stopping recording');

        if (!this.secureRecorder) {
            throw new NoActiveRecordingException();
        }

        const { filePath, measuredDurationMs } = await this.secureRecorder.stop();

        // The native stop ended the absorber: the live pass reads its queued
        // lots through, flushes the open phrase and lands the final cursor
        // BEFORE the queue is built, so a clean recording leaves no vad job to
        // run.
        await this.livePcmPump.finish();

        const encounter = this.getEncounter();
        await this.encounterRepository.updateStatus(encounter, EncounterStatus.ToProcess, measuredDurationMs);
        this.disposeRecorder();
        await this.pipeline.enqueueEncounter(encounter);
        this.recordingStatus.markRecordingStopped();

        return filePath;
    }

    public cleanup(): void {
        this.logger.debug('Cleaning up');
        this.disposeRecorder();
        void this.livePcmPump.finish();
        this.recordingStatus.markRecordingStopped();
        this.encounter = null;
        this.therapist = null;
    }

    private async ensurePermission(): Promise<void> {
        try {
            const hasPermission = await SecureRecorderModule.hasPermission();
            this.logger.debug('Permission check', { hasPermission });

            if (hasPermission) {
                return;
            }

            this.logger.debug('Requesting permission');
            const granted = await SecureRecorderModule.requestPermission();

            if (!granted) {
                throw new RecordingPermissionException();
            }
        } catch (error: unknown) {
            // Re-throw RecordingPermissionException as-is
            if (error instanceof RecordingPermissionException) {
                throw error;
            }

            this.logger.error('Permission check failed', {
                errorMessage: ErrorMessage.describe(error),
                errorName: error instanceof Error ? error.constructor.name : 'unknown',
            });
            throw error;
        }
    }

    private async getTherapist(): Promise<Therapist> {
        if (this.therapist) {
            return this.therapist;
        }

        const therapist = await this.therapistRepository.findCurrent();
        if (!therapist) {
            throw new NoActiveTherapistException();
        }

        this.therapist = therapist;
        return therapist;
    }

    private getEncounter(): Encounter {
        if (!this.encounter) {
            throw new NoActiveRecordingException();
        }
        return this.encounter;
    }

    private disposeRecorder(): void {
        if (this.secureRecorder) {
            this.secureRecorder.onlevelchange = null;
            this.secureRecorder.dispose();
            this.secureRecorder = null;
        }
    }
}

Container.register(
    EncounterRecorder,
    () =>
        new EncounterRecorder(
            Container.get(EncounterRepository),
            Container.get(TherapistRepository),
            (sessionId: string) => new SecureRecorderModule(sessionId),
            Container.get(ActiveRecordingTracker),
            Container.get(PipelineLifecycle),
            Container.get(LivePcmPump),
            Container.get(AppLogger),
        ),
);
