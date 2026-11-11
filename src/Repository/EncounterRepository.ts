import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { EntityRepository, type EntityName } from '@mikro-orm/core';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Encounter } from '@/Entity/Encounter';
import type { SpeechTurn } from '@/Entity/Transcription';
import type { Transcription } from '@/Entity/Transcription';
import { EncounterStatus } from '@/Entity/Type';
import { EncounterNotFound } from '@/Exception/EncounterNotFound';
import { AbstractRepository } from './AbstractRepository';

dayjs.extend(utc);

export class EncounterRepository extends AbstractRepository<Encounter> {
    private get logger(): AppLogger {
        return Container.get(AppLogger);
    }

    /**
     * Transition an encounter to a new status, optionally updating duration.
     *
     * @throws {EncounterNotFound} If the encounter does not exist in storage.
     */
    public async updateStatus(encounter: Encounter, status: EncounterStatus, durationMs?: number): Promise<void> {
        await this.ensureExists(encounter);
        encounter.setStatus(status);
        if (durationMs !== undefined) {
            encounter.setTotalDuration(durationMs);
        }
        encounter.setUpdatedAt(dayjs.utc());
        await this.persist(encounter);

        this.logger.debug('[EncounterRepository] Encounter status updated', {
            encounterUuid: encounter.getUuid(),
            status,
            durationMs,
        });
    }

    /**
     * Finalize an encounter after a recording segment:
     * attach the encrypted audio path, accumulate duration, and mark as ToProcess.
     *
     * @throws {EncounterNotFound} If the encounter does not exist in storage.
     */
    public async addRecording(encounter: Encounter, filePath: string, durationMs: number): Promise<void> {
        await this.ensureExists(encounter);
        encounter.setStatus(EncounterStatus.ToProcess);
        encounter.setUpdatedAt(dayjs.utc());
        encounter.addEncryptedAudioPathWithDuration(filePath, durationMs);
        await this.persist(encounter);

        this.logger.debug('[EncounterRepository] Encounter updated with recording', {
            encounterUuid: encounter.getUuid(),
            status: EncounterStatus.ToProcess,
            totalDuration: encounter.getTotalDuration(),
            encryptedAudioPath: filePath,
        });
    }

    /** Finds an encounter by one of its encrypted audio paths, or null. */
    public async findByEncryptedAudioPath(path: string): Promise<Encounter | null> {
        const encounters = await this.findAll();

        return encounters.find((encounter) => encounter.getEncryptedAudioPaths().includes(path)) ?? null;
    }

    /** Most recent encounter by creation time, or null when the store is empty. */
    public async findLatest(): Promise<Encounter | null> {
        const encounters = await this.findAll();
        const ordered = [...encounters].sort((first, second) => second.createdAt.valueOf() - first.createdAt.valueOf());

        return ordered[0] ?? null;
    }

    /** Persists the transcription of the aggregate, replacing the previous one (1:1 with the encounter). */
    public async recordTranscription(
        encounter: Encounter,
        speechTurns: SpeechTurn[],
        modelName: string,
        modelVersion: string,
    ): Promise<Transcription> {
        const existing = await this.transcriptionRepository.findOne({ encounterId: encounter.uuid });

        if (existing == null) {
            const transcription = this.transcriptionRepository.create({
                encounterId: encounter.uuid,
                modelName,
                modelVersion,
                speechTurns,
            });
            await this.getEntityManager().upsert(transcription);

            return transcription;
        }

        existing.setModelName(modelName);
        existing.setModelVersion(modelVersion);
        existing.setSpeechTurns(speechTurns);
        await this.getEntityManager().upsert(existing);

        return existing;
    }

    /** The transcription of the aggregate, or null when never transcribed. */
    public async findTranscriptionOf(encounter: Encounter): Promise<Transcription | null> {
        return this.transcriptionRepository.findOne({ encounterId: encounter.uuid });
    }

    private async ensureExists(encounter: Encounter): Promise<void> {
        if (!(await this.exists(encounter.getUuid()))) {
            throw new EncounterNotFound(encounter.getUuid());
        }
    }

    /** Type-only Transcription import: a value import would close the entity schema cycle
     * Encounter -> Repository -> Transcription -> Encounter and break schema discovery;
     * the repository is therefore resolved by entity name. */
    private get transcriptionRepository(): EntityRepository<Transcription> {
        return this.getEntityManager().getRepository<Transcription>('Transcription' as unknown as EntityName<Transcription>);
    }
}

Container.register(EncounterRepository, () => Database.getEntityManager().getRepository(Encounter));
