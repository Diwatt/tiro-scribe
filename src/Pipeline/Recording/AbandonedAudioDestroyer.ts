import { type RecordedFile, SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Encounter } from '@/Entity/Encounter';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { ActiveRecordingTracker } from '../DeviceState/ActiveRecordingTracker';
import { StepGraph } from '../Orchestration/StepGraph';

/**
 * AbandonedAudioDestroyer - the boot pass over the encrypted recordings: a
 * crash before the encounter persist leaves a file no row references, and a
 * failed shred leaves the file of an encounter whose audio was already
 * released behind. Both are destroyed here; a live capture or an encounter
 * still holding audio work (StepGraph.isAudioConsumed) keeps its
 * audio. Counters only in the logs.
 */
export class AbandonedAudioDestroyer {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly recordingStatus: ActiveRecordingTracker,
        private readonly stepGraph: StepGraph,
        private readonly logger: AppLogger,
    ) {}

    public async destroy(): Promise<void> {
        if (this.recordingStatus.isRecordingInProgress()) {
            this.logger.info('[AbandonedAudioDestroyer] capture live, boot destroy skipped');

            return;
        }

        const recordedFiles = await SecureRecorder.getRecordedFiles(Encounter.SESSION_PREFIX);
        const encounterRecordings = await this.classifyEncounterRecordings();
        const abandonedFiles = recordedFiles.filter((file) => this.isAbandoned(file, encounterRecordings));
        const counters = await this.destroyAll(abandonedFiles, encounterRecordings);

        this.logger.info('[AbandonedAudioDestroyer] abandoned audio destroyed', {
            nbRecordingsInspected: recordedFiles.length,
            ...counters,
        });
    }

    /** Splits the paths the encounter rows carry: `referenced` are the live or
     * archived recordings, `shredded` the ones whose audio was released (every
     * audio step completed — their file should already be gone, a surviving one
     * is a failed shred). */
    private async classifyEncounterRecordings(): Promise<{
        referencedPaths: Set<string>;
        shreddedPaths: Set<string>;
    }> {
        const referencedPaths = new Set<string>();
        const shreddedPaths = new Set<string>();
        for (const encounter of await this.encounterRepository.findAll()) {
            const queueItems = await this.queueItemRepository.findByEncounter(encounter.getUuid());
            const isAudioReleased = this.stepGraph.isAudioConsumed(queueItems);
            for (const path of encounter.getEncryptedAudioPaths()) {
                referencedPaths.add(path);
                if (isAudioReleased) {
                    shreddedPaths.add(path);
                }
            }
        }

        return { referencedPaths, shreddedPaths };
    }

    /** Abandoned is a file with no encounter row at all, or the leftover of an
     * encounter whose audio was released. Anything else may still be re-read. */
    private isAbandoned(
        file: RecordedFile,
        encounterRecordings: {
            readonly referencedPaths: ReadonlySet<string>;
            readonly shreddedPaths: ReadonlySet<string>;
        },
    ): boolean {
        const hasNoEncounterRow = !encounterRecordings.referencedPaths.has(file.path);
        const isLeftoverOfTranscribedAudio = !hasNoEncounterRow && encounterRecordings.shreddedPaths.has(file.path);

        return hasNoEncounterRow || isLeftoverOfTranscribedAudio;
    }

    private async destroyAll(
        files: readonly RecordedFile[],
        encounterRecordings: { readonly referencedPaths: ReadonlySet<string> },
    ): Promise<{ nbOrphansRemoved: number; nbLeftoversRemoved: number; bytesFreed: number }> {
        let nbOrphansRemoved = 0;
        let nbLeftoversRemoved = 0;
        let bytesFreed = 0;
        for (const file of files) {
            try {
                await SecureRecorder.destroy(file.path);
                bytesFreed += file.sizeBytes;
                if (encounterRecordings.referencedPaths.has(file.path)) {
                    nbLeftoversRemoved += 1;
                } else {
                    nbOrphansRemoved += 1;
                }
            } catch (error: unknown) {
                this.logger.warn('[AbandonedAudioDestroyer] shred failed', {
                    path: file.path,
                    message: error instanceof Error ? error.message : String(error),
                });
            }
        }

        return { nbOrphansRemoved, nbLeftoversRemoved, bytesFreed };
    }
}

Container.register(
    AbandonedAudioDestroyer,
    () =>
        new AbandonedAudioDestroyer(
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(ActiveRecordingTracker),
            Container.get(StepGraph),
            Container.get(AppLogger),
        ),
);
