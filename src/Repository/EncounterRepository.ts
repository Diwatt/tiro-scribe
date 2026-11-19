import type { EntityName, EntityRepository } from '@mikro-orm/core';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/EncounterStatus';
import { Therapist } from '@/Entity/Therapist';
import type { SpeechTurn, Transcription } from '@/Entity/Transcription';
import { EncounterNotFound } from '@/Exception/EncounterNotFound';
import { AbstractRepository } from './AbstractRepository';

dayjs.extend(utc);

export class EncounterRepository extends AbstractRepository<Encounter> {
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

    /** Whether changing the encounter language would invalidate the stored
        transcription: a transcription exists and the language actually changes.
        Ask BEFORE changeLanguage — the answer reads the current language tag. */
    public async isRetranscriptionNeeded(encounter: Encounter, languageTag: string): Promise<boolean> {
        await this.ensureExists(encounter);
        const isTranscribed = (await this.findTranscriptionOf(encounter)) !== null;

        return isTranscribed && encounter.getLanguageTag() !== languageTag;
    }

    /** Changes the encounter language; persistence only. The re-transcription
        decision is isRetranscriptionNeeded, asked before the change. */
    public async changeLanguage(encounter: Encounter, languageTag: string): Promise<void> {
        await this.ensureExists(encounter);
        encounter.setLanguageTag(languageTag);
        encounter.setUpdatedAt(dayjs.utc());
        await this.persist(encounter);

        this.logger.debug('[EncounterRepository] Encounter language changed', {
            encounterUuid: encounter.getUuid(),
            languageTag,
        });
    }

    /** Every encounter, creation order: the pipeline backfill iterates them. */
    public async listAll(): Promise<Encounter[]> {
        return this.find({}, { orderBy: { createdAt: 'asc' } });
    }

    /** Finds the encounter of a recording or creates it as ToProcess: the
     * entry point the pipeline queue needs before any step runs. */
    public async findOrCreateForRecording(encryptedPath: string, therapistId: string): Promise<Encounter> {
        const existing = await this.findByEncryptedAudioPath(encryptedPath);
        if (existing != null) {
            return existing;
        }

        const encounter = new Encounter({
            encryptedAudioPaths: [encryptedPath],
            status: EncounterStatus.ToProcess,
            therapistId,
            languageTag: await this.therapistLanguageTag(therapistId),
        });
        const em = this.getEntityManager();
        em.persist(encounter);
        await em.flush();
        this.logger.debug('[EncounterRepository] encounter found or created for recording', { encryptedPath });

        return encounter;
    }

    /**
     * Records the transcription of an encrypted recording: finds or creates the
     * encounter for the path, marks it Completed and replaces its transcription
     * (1:1) through the aggregate — the encounter attaches its child via
     * addTranscription and one Unit-of-Work flush writes both rows. The duration
     * is derived from the turns at creation only, so multi-recording encounters
     * keep their accumulated duration.
     */
    public async recordTranscription(
        encryptedPath: string,
        speechTurns: SpeechTurn[],
        therapistId: string,
        modelName: string,
        modelVersion: string,
    ): Promise<Encounter> {
        const existing = await this.findByEncryptedAudioPath(encryptedPath);
        const encounter =
            existing ??
            new Encounter({
                encryptedAudioPaths: [encryptedPath],
                status: EncounterStatus.ToProcess,
                therapistId,
                languageTag: await this.therapistLanguageTag(therapistId),
            });
        encounter.setStatus(EncounterStatus.Completed);
        encounter.setUpdatedAt(dayjs.utc());

        const existingTranscription = await this.findTranscriptionOf(encounter);
        const transcription =
            existingTranscription ??
            this.transcriptionRepository.create({
                encounterId: encounter.uuid,
                modelName,
                modelVersion,
                speechTurns,
            });
        if (existingTranscription === null) {
            encounter.addTranscription(transcription);
            if (existing === null) {
                encounter.setTotalDuration(transcription.getTotalDurationMs());
            }
        }
        transcription.setModelName(modelName);
        transcription.setModelVersion(modelVersion);
        transcription.setSpeechTurns(speechTurns);

        const em = this.getEntityManager();
        em.persist(encounter);
        em.persist(transcription);
        await em.flush();

        this.logger.debug('[EncounterRepository] Transcription recorded', {
            encounterUuid: encounter.getUuid(),
            nbSpeechTurns: speechTurns.length,
            createdEncounter: existing === null,
        });

        return encounter;
    }

    /** The transcription of the aggregate, or null when never transcribed. */
    public async findTranscriptionOf(encounter: Encounter): Promise<Transcription | null> {
        return this.transcriptionRepository.findOne({ encounterId: encounter.uuid });
    }

    /** Deletes the transcription row of the encounter: an invalidation replay
     * starts from an empty row, so stale turns never survive a model change. */
    public async deleteTranscriptionOf(encounterId: string): Promise<void> {
        await this.transcriptionRepository.nativeDelete({ encounterId });
    }

    /** Finds or creates the transcription row and replaces the turns of one
     * window: the asr step's window checkpoint. A replay replaces the turns of
     * a window by range, never duplicating. */
    public async replaceWindowTurns(
        encounter: Encounter,
        modelName: string,
        modelVersion: string,
        windowIndex: number,
        turns: SpeechTurn[],
    ): Promise<void> {
        const existing = await this.findTranscriptionOf(encounter);
        const row =
            existing ??
            this.transcriptionRepository.create({
                encounterId: encounter.getUuid(),
                modelName,
                modelVersion,
                speechTurns: [],
            });
        row.setModelName(modelName);
        row.setModelVersion(modelVersion);
        row.replaceWindowTurns(windowIndex, turns);
        const em = this.getEntityManager();
        em.persist(row);
        await em.flush();
    }

    /** Whether a transcription row exists for the encounter. */
    public async existsTranscriptionOf(encounterId: string): Promise<boolean> {
        return (await this.transcriptionRepository.findOne({ encounterId })) !== null;
    }

    private async ensureExists(encounter: Encounter): Promise<void> {
        if (!(await this.exists(encounter.getUuid()))) {
            throw new EncounterNotFound(encounter.getUuid());
        }
    }

    /** The working language the encounter is prefilled with: the therapist's default. */
    private async therapistLanguageTag(therapistId: string): Promise<string> {
        const therapist = await this.getEntityManager().findOne(Therapist, { uuid: therapistId });

        return therapist?.getDefaultLanguageTag() ?? Therapist.DEFAULT_LANGUAGE_TAG;
    }

    /** Type-only Transcription import: a value import would close the entity schema cycle
     * Encounter -> Repository -> Transcription -> Encounter and break schema discovery;
     * the repository is therefore resolved by entity name. */
    private get transcriptionRepository(): EntityRepository<Transcription> {
        return this.getEntityManager().getRepository<Transcription>(
            'Transcription' as unknown as EntityName<Transcription>,
        );
    }

    private get logger(): AppLogger {
        return Container.get(AppLogger);
    }
}

Container.register(EncounterRepository, () => Database.getEntityManager().getRepository(Encounter));
