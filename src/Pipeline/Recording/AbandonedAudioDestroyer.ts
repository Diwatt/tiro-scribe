import { type RecordedFile, SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { TherapistAccessStatus, TherapistRepository } from '@/Repository/TherapistRepository';
import { ActiveRecordingTracker } from '../DeviceState/ActiveRecordingTracker';
import { StepGraph } from '../Orchestration/StepGraph';

/**
 * AbandonedAudioDestroyer - the boot pass over the encrypted recordings: a
 * crash before the encounter persist leaves a file no row references, and a
 * failed shred leaves the file of an encounter whose audio was already
 * released behind. Both are destroyed here; a live capture or an encounter
 * still holding audio work (StepGraph.isAudioConsumed) keeps its
 * audio. Counters only in the logs. The sweep never runs against a database
 * that is not unlocked (no therapist row): an uninitialized vault reads as
 * an empty database and would orphan every recording on disk.
 */
export class AbandonedAudioDestroyer {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly therapistRepository: TherapistRepository,
        private readonly recordingStatus: ActiveRecordingTracker,
        private readonly stepGraph: StepGraph,
        private readonly logger: AppLogger,
    ) {}

    public async destroy(): Promise<void> {
        if (this.recordingStatus.isRecordingInProgress()) {
            this.logger.info('[AbandonedAudioDestroyer] capture live, boot destroy skipped');

            return;
        }

        try {
            const accessStatus = await this.therapistRepository.getAccessStatus();
            if (accessStatus !== TherapistAccessStatus.Active) {
                this.logger.warn('[AbandonedAudioDestroyer] database not unlocked (no therapist), sweep skipped');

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
        } catch (error: unknown) {
            this.logger.warn('[AbandonedAudioDestroyer] database unavailable, sweep skipped', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    /** Splits the basenames the encounter rows carry: `referenced` are the live
     * or archived recordings, `shredded` the ones whose audio was released
     * (every audio step completed — their file should already be gone, a
     * surviving one is a failed shred). Basenames, because a container UUID
     * change between runs must never orphan a referenced recording. */
    private async classifyEncounterRecordings(): Promise<{
        referencedBaseNames: Set<string>;
        shreddedBaseNames: Set<string>;
    }> {
        const referencedBaseNames = new Set<string>();
        const shreddedBaseNames = new Set<string>();
        // one query for every queue item, grouped in memory: the boot pass
        // must not await one round-trip per encounter
        const allQueueItems = await this.queueItemRepository.findAll();
        const allEncounters = await this.encounterRepository.findAll();
        const queueItemsByEncounter = new Map<string, QueueItem[]>();
        for (const queueItem of allQueueItems) {
            const encounterItems = queueItemsByEncounter.get(queueItem.getEncounterId()) ?? [];
            encounterItems.push(queueItem);
            queueItemsByEncounter.set(queueItem.getEncounterId(), encounterItems);
        }
        for (const encounter of allEncounters) {
            const isAudioReleased = this.stepGraph.isAudioConsumed(
                queueItemsByEncounter.get(encounter.getUuid()) ?? [],
            );
            for (const path of encounter.getEncryptedAudioPaths()) {
                const baseName = AbandonedAudioDestroyer.getBaseNameOf(path);
                referencedBaseNames.add(baseName);
                if (isAudioReleased) {
                    shreddedBaseNames.add(baseName);
                }
            }
        }

        return { referencedBaseNames, shreddedBaseNames };
    }

    /** Abandoned is a file with no encounter row at all, or the leftover of an
     * encounter whose audio was released. Anything else may still be re-read:
     * an encounter with any audio step not completed (pending, running or
     * failed) is never audio-consumed, so its file is neither. */
    private isAbandoned(
        file: RecordedFile,
        encounterRecordings: {
            readonly referencedBaseNames: ReadonlySet<string>;
            readonly shreddedBaseNames: ReadonlySet<string>;
        },
    ): boolean {
        const baseName = AbandonedAudioDestroyer.getBaseNameOf(file.path);
        const hasNoEncounterRow = !encounterRecordings.referencedBaseNames.has(baseName);
        const isLeftoverOfTranscribedAudio =
            !hasNoEncounterRow && encounterRecordings.shreddedBaseNames.has(baseName);

        return hasNoEncounterRow || isLeftoverOfTranscribedAudio;
    }

    private async destroyAll(
        files: readonly RecordedFile[],
        encounterRecordings: { readonly referencedBaseNames: ReadonlySet<string> },
    ): Promise<{ nbOrphansRemoved: number; nbLeftoversRemoved: number; bytesFreed: number }> {
        let nbOrphansRemoved = 0;
        let nbLeftoversRemoved = 0;
        let bytesFreed = 0;
        for (const file of files) {
            try {
                await SecureRecorder.destroy(file.path);
                bytesFreed += file.sizeBytes;
                if (encounterRecordings.referencedBaseNames.has(AbandonedAudioDestroyer.getBaseNameOf(file.path))) {
                    nbLeftoversRemoved += 1;
                } else {
                    nbOrphansRemoved += 1;
                }
            } catch (error: unknown) {
                this.logger.warn('[AbandonedAudioDestroyer] shred failed', {
                    path: file.path,
                    message: ErrorMessage.describe(error),
                });
            }
        }

        return { nbOrphansRemoved, nbLeftoversRemoved, bytesFreed };
    }

    /** The file name of a recording path, scheme and container folders aside. */
    private static getBaseNameOf(path: string): string {
        const withoutScheme = path.startsWith('file://') ? path.slice('file://'.length) : path;
        const lastSlashIndex = withoutScheme.lastIndexOf('/');

        return lastSlashIndex >= 0 ? withoutScheme.slice(lastSlashIndex + 1) : withoutScheme;
    }
}

Container.register(
    AbandonedAudioDestroyer,
    () =>
        new AbandonedAudioDestroyer(
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(TherapistRepository),
            Container.get(ActiveRecordingTracker),
            Container.get(StepGraph),
            Container.get(AppLogger),
        ),
);
