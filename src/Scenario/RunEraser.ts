import type { SqlEntityManager } from '@mikro-orm/sql';
import { Directory, File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import {
    AsrSegment,
    Encounter,
    EncounterAcousticQuality,
    EncounterSummary,
    EncounterVadTrack,
    Patient,
    QueueItem,
    SpeechTrackStatement,
    SpokenPhrase,
    TranscriptChunk,
    Transcription,
    TranscriptSearchToken,
    TurnProsodyRecord,
} from '@/Entity';
import { PipelineLifecycle } from '@/Pipeline';
import { IngestJournal } from './IngestJournal';

/**
 * RunEraser - wipes what the last scenario run produced (encounters,
 * patients, queue, transcripts, measures, encrypted audio and the ingest
 * journal) so the pack can be ingested again; the vault, the therapist, the
 * downloaded models and the pack stay in place.
 */
export class RunEraser {
    /** Children before parents: the deletes run as-is, whatever the foreign
     * key policy of the connection. */
    public static readonly ENCOUNTER_ENTITIES = [
        TranscriptSearchToken,
        TranscriptChunk,
        TurnProsodyRecord,
        SpokenPhrase,
        SpeechTrackStatement,
        AsrSegment,
            EncounterSummary,
        EncounterAcousticQuality,
        EncounterVadTrack,
        QueueItem,
        Transcription,
        Encounter,
        Patient,
    ] as const;

    public constructor(
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly writeQueue: DatabaseWriteQueue,
        private readonly journal: IngestJournal,
        private readonly logger: AppLogger,
    ) {}

    public async erase(): Promise<void> {
        await this.pipelineLifecycle.stop();
        try {
            const nbDeletedAudioFiles = RunEraser.eraseEncryptedAudio();
            await this.writeQueue.run((entityManager) => this.deleteEncounterData(entityManager));
            await this.journal.clear();
            this.logger.info('[RunEraser] scenario run erased', { nbDeletedAudioFiles });
        } finally {
            this.pipelineLifecycle.start();
        }
    }

    private async deleteEncounterData(entityManager: SqlEntityManager): Promise<void> {
        for (const entity of RunEraser.ENCOUNTER_ENTITIES) {
            await entityManager.nativeDelete<object>(entity, {});
        }
    }

    private static eraseEncryptedAudio(): number {
        const directory = new Directory(Paths.document.uri);
        if (!directory.exists) {
            return 0;
        }
        let nbDeletedFiles = 0;
        for (const entry of directory.list()) {
            if (entry instanceof File && entry.name.endsWith('.dat')) {
                entry.delete();
                nbDeletedFiles += 1;
            }
        }

        return nbDeletedFiles;
    }
}

Container.register(
    RunEraser,
    () =>
        new RunEraser(
            Container.get(PipelineLifecycle),
            Container.get(DatabaseWriteQueue),
            Container.get(IngestJournal),
            Container.get(AppLogger),
        ),
);
