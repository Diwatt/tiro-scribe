import type { EntityName, EntityRepository } from '@mikro-orm/core';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import type { EncounterAcousticQualityRepository } from './EncounterAcousticQualityRepository';
import { EncounterStatus } from '@/Entity/EncounterStatus';
import type { EncounterSummary } from '@/Entity/EncounterSummary';
import type { RecoveryStatus } from '@/Entity/RecoveryStatus';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SummaryBlock } from '@/Entity/SummaryBlock';
import { Therapist } from '@/Entity/Therapist';
import type { Transcription } from '@/Entity/Transcription';
import { PipelineException } from '@/Exception';
import { EncounterNotFoundException } from '@/Exception/EncounterNotFoundException';
import { PatientNotFoundException } from '@/Exception/PatientNotFoundException';
import { SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition/SpeakerModelContract';
import { AbstractRepository } from './AbstractRepository';

dayjs.extend(utc);

export class EncounterRepository extends AbstractRepository<Encounter> {
    /**
     * Transition an encounter to a new status, optionally updating duration.
     *
     * @throws {EncounterNotFoundException} If the encounter does not exist in storage.
     */
    public async updateStatus(encounter: Encounter, status: EncounterStatus, durationMs?: number): Promise<void> {
        await this.ensureExists(encounter);
        const updatedAt = dayjs.utc();
        encounter.setStatus(status);
        if (durationMs !== undefined) {
            encounter.setTotalDuration(durationMs);
        }
        encounter.setUpdatedAt(updatedAt);
        // own columns only: the caller's instance predates the writes of other
        // producers (the live vad cursor notably), a full-row upsert would
        // overwrite them with its stale values
        await this.runWrite((entityManager) =>
            entityManager
                .createQueryBuilder(Encounter)
                .update({
                    status,
                    updatedAt,
                    ...(durationMs === undefined ? {} : { totalDuration: durationMs }),
                })
                .where({ uuid: encounter.getUuid() })
                .execute(),
        );
        this.getEntityManager().getUnitOfWork().unsetIdentity(encounter);

        this.logger.debug('[EncounterRepository] Encounter status updated', {
            encounterUuid: encounter.getUuid(),
            status,
            durationMs,
        });
    }

    /** Moves the encounter to its terminal Completed status once the whole
     * pipeline finished. The write runs on the unit's fork and the managed
     * instance is updated in place: unsetting the identity would drop the FK of
     * the queue items already managed in the same entity manager (mapToPk
     * reference), so the caller's identity map stays coherent instead. */
    public async markAsCompleted(encounterUuid: string): Promise<void> {
        const encounter = await this.getEntityManager().findOne(Encounter, { uuid: encounterUuid });
        if (encounter == null) {
            return;
        }
        const updatedAt = dayjs.utc();
        await this.runWrite((entityManager) =>
            entityManager
                .createQueryBuilder(Encounter)
                .update({ status: EncounterStatus.Completed, updatedAt })
                .where({ uuid: encounterUuid })
                .execute(),
        );
        encounter.setStatus(EncounterStatus.Completed);
        encounter.setUpdatedAt(updatedAt);
        this.logger.debug('[EncounterRepository] encounter completed', { encounterUuid });
    }

    /** Completes the boot recovery of a crash-cut session: the real duration,
        the interruption signal and straight to ToProcess for the backfill.

        @throws {EncounterNotFoundException} If the encounter does not exist in storage. */
    public async markRecovered(
        encounter: Encounter,
        recordedDurationMs: number,
        recovery: RecoveryStatus | null,
    ): Promise<void> {
        await this.ensureExists(encounter);
        const updatedAt = dayjs.utc();
        encounter.setStatus(EncounterStatus.ToProcess);
        encounter.setTotalDuration(recordedDurationMs);
        encounter.setRecoveryStatus(recovery);
        encounter.setUpdatedAt(updatedAt);
        // own columns only: the crashed capture's live vad cursor stays intact
        await this.runWrite((entityManager) =>
            entityManager
                .createQueryBuilder(Encounter)
                .update({
                    status: EncounterStatus.ToProcess,
                    totalDuration: recordedDurationMs,
                    recoveryStatus: recovery,
                    updatedAt,
                })
                .where({ uuid: encounter.getUuid() })
                .execute(),
        );
        this.getEntityManager().getUnitOfWork().unsetIdentity(encounter);

        this.logger.debug('[EncounterRepository] recovered encounter marked', {
            encounterUuid: encounter.getUuid(),
            recordedDurationMs,
            recovery,
        });
    }

    /**
     * Finalize an encounter after a recording segment:
     * attach the encrypted audio path, accumulate duration, and mark as ToProcess.
     *
     * @throws {EncounterNotFoundException} If the encounter does not exist in storage.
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
        const isTranscribed = (await this.findTranscription(encounter)) !== null;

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

    /** Persists how far the live vad pass covered the recording: the seed
        cursor the vad queue item is created with at the enqueue. */
    public async updateLiveVadCoveredMsById(encounterId: string, coveredMs: number): Promise<void> {
        const encounter = await this.findOne({ uuid: encounterId });
        if (encounter == null) {
            return;
        }
        encounter.setLiveVadCoveredMs(coveredMs);
        encounter.setUpdatedAt(dayjs.utc());
        await this.persist(encounter);
    }

    /** Every encounter, creation order: the pipeline backfill iterates them. */
    public async listAll(): Promise<Encounter[]> {
        return this.find({}, { orderBy: { createdAt: 'asc' } });
    }

    /** The encounters sitting in one status: the boot recovery scans the ones a crash left Recording. */
    public async findByStatus(status: EncounterStatus): Promise<Encounter[]> {
        return this.find({ status }, { orderBy: { createdAt: 'asc' } });
    }

    /** The most recent encounters, newest first: the home's recent list. */
    public async findRecent(limit: number): Promise<Encounter[]> {
        return this.find({}, { orderBy: { createdAt: 'desc' }, limit });
    }

    /** Every encounter of the device, newest first: the full encounters list. */
    public async findAllNewestFirst(): Promise<Encounter[]> {
        return this.find({}, { orderBy: { createdAt: 'desc' } });
    }

    /** The encounters the diarization attached to a patient, newest first: the patients list groups them. */
    public async findAttachedToPatient(): Promise<Encounter[]> {
        return this.find({ patientId: { $ne: null } }, { orderBy: { createdAt: 'desc' } });
    }

    /** The encounters of one patient, newest first: the patient sheet. */
    public async findByPatient(patientUuid: string): Promise<Encounter[]> {
        return this.find({ patientId: patientUuid }, { orderBy: { createdAt: 'desc' } });
    }

    /** The patient's encounters strictly before a date whose acoustic quality
     * clears the floor on the given device, newest first: the habit history. */
    public async findComparableHistory(
        patientUuid: string,
        before: dayjs.Dayjs,
        deviceModel: string,
        minSignalToNoiseDb: number,
    ): Promise<Encounter[]> {
        const deviceByEncounterId = await this.findComparableDeviceModels(minSignalToNoiseDb);
        const encounters = await this.findByPatient(patientUuid);

        return encounters.filter(
            (encounter) =>
                encounter.getCreatedAt().valueOf() < before.valueOf() &&
                deviceByEncounterId.get(encounter.getUuid()) === deviceModel,
        );
    }

    /** The device model of the patient's most recent comparable-quality encounter
     * strictly before a date, or '' when there is none. */
    public async findMostRecentComparableDeviceModel(
        patientUuid: string,
        before: dayjs.Dayjs,
        minSignalToNoiseDb: number,
    ): Promise<string> {
        const encounters = (await this.findByPatient(patientUuid)).filter(
            (encounter) => encounter.getCreatedAt().valueOf() < before.valueOf(),
        );
        if (encounters.length === 0) {
            return '';
        }
        const deviceByEncounterId = await this.findComparableDeviceModels(minSignalToNoiseDb);
        for (const encounter of encounters) {
            const deviceModel = deviceByEncounterId.get(encounter.getUuid());
            if (deviceModel) {
                return deviceModel;
            }
        }

        return '';
    }

    /** The encounter's rank among its patient's encounters (1 for the first),
     * counted in creation order; null while no patient is attached. */
    public async getRankForPatient(encounter: Encounter): Promise<number | null> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return null;
        }
        const patientEncounters = await this.find({ patientId });
        const createdAt = encounter.getCreatedAt().valueOf();

        return patientEncounters.filter((candidate) => candidate.getCreatedAt().valueOf() <= createdAt).length;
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
        await this.runWrite(async (entityManager) => {
            entityManager.persist(encounter);
            await entityManager.flush();
        });
        this.logger.debug('[EncounterRepository] encounter found or created for recording', { encryptedPath });

        return encounter;
    }

    /** The transcription of the aggregate, or null when never transcribed. */
    public async findTranscription(encounter: Encounter): Promise<Transcription | null> {
        return this.transcriptionRepository.findOne({ encounterId: encounter.uuid });
    }

    /** Deletes the encounter's transcription: an invalidation replay starts
     * from an empty aggregate, so stale turns never survive a model change. */
    public async deleteTranscription(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) =>
            entityManager.nativeDelete('Transcription' as unknown as EntityName<Transcription>, { encounterId }),
        );
    }

    /** Finds or creates the transcription ON THE UNIT'S FORK and replaces the
     * turns of one segment: the asr step's segment checkpoint. A replay replaces
     * the turns of a segment by range, never duplicating. Loading on the fork
     * keeps consecutive segments from writing over a stale cached entity. */
    public async replaceSegmentTurns(
        encounter: Encounter,
        modelName: string,
        modelVersion: string,
        modelFileChecksum: string,
        segmentIndex: number,
        turns: SpeechTurn[],
    ): Promise<void> {
        await this.runWrite(async (entityManager) => {
            const existing = await entityManager.findOne('Transcription' as unknown as EntityName<Transcription>, {
                encounterId: encounter.getUuid(),
            });
            const transcription =
                existing ??
                entityManager.create('Transcription' as unknown as EntityName<Transcription>, {
                    encounterId: encounter.getUuid(),
                    modelName,
                    modelVersion,
                    modelFileChecksum,
                    speechTurns: [],
                });
            transcription.setModelName(modelName);
            transcription.setModelVersion(modelVersion);
            transcription.setModelFileChecksum(modelFileChecksum);
            transcription.replaceSegmentTurns(segmentIndex, turns);
            entityManager.persist(transcription);
            await entityManager.flush();
        });
    }

    /** Whether the encounter has a transcription. */
    public async existsTranscription(encounterId: string): Promise<boolean> {
        return (await this.transcriptionRepository.findOne({ encounterId })) !== null;
    }

    /** Persists the diarization outcome on the unit's fork: the attributed
     * turns replace the stored ones turn by turn, the ASR identity stays. */
    public async applySpeakerAttribution(encounter: Encounter, attributedTurns: readonly SpeechTurn[]): Promise<void> {
        await this.runWrite(async (entityManager) => {
            const transcription = await entityManager.findOne('Transcription' as unknown as EntityName<Transcription>, {
                encounterId: encounter.getUuid(),
            });
            if (transcription == null) {
                throw new PipelineException(
                    `The speaker attribution found no transcription for encounter ${encounter.getUuid()}`,
                );
            }
            transcription.applySpeakerAttribution(attributedTurns);
            entityManager.persist(transcription);
            await entityManager.flush();
        });
    }

    /** Every turn back to unattributed, text and bounds untouched: the speaker
     * attribution's clearOutput. A missing transcription is a silent no-op. */
    public async resetSpeakerAttribution(encounterId: string): Promise<void> {
        await this.runWrite(async (entityManager) => {
            const transcription = await entityManager.findOne('Transcription' as unknown as EntityName<Transcription>, {
                encounterId,
            });
            if (transcription == null) {
                return;
            }
            transcription.resetSpeakerAttribution();
            entityManager.persist(transcription);
            await entityManager.flush();
        });
    }

    /** The summary of the aggregate, or null when never summarized. */
    public async findEncounterSummary(encounterId: string): Promise<EncounterSummary | null> {
        return this.encounterSummaryRepository.findOne({ encounterId });
    }

    /** Persists one map block on the unit's fork: the block of that index is
     * replaced, the previous ones stay - a replay resumes where it stopped. */
    public async persistSummaryBlock(
        encounterId: string,
        block: SummaryBlock,
        modelName: string,
        modelVersion: string,
        promptVersion: string,
    ): Promise<void> {
        await this.runWrite(async (entityManager) => {
            const existing = await entityManager.findOne(
                'EncounterSummary' as unknown as EntityName<EncounterSummary>,
                {
                    encounterId,
                },
            );
            const summary =
                existing ??
                entityManager.create('EncounterSummary' as unknown as EntityName<EncounterSummary>, {
                    encounterId,
                });
            summary.setModelIdentity(modelName, modelVersion, promptVersion);
            summary.setBlock(block);
            entityManager.persist(summary);
            await entityManager.flush();
        });
    }

    /** The reduce checkpoint: the merged summary text and the completion flag
     * land in one write, so a summary is never half-read. */
    public async completeEncounterSummary(encounterId: string, text: string): Promise<void> {
        await this.runWrite(async (entityManager) => {
            const summary = await entityManager.findOne('EncounterSummary' as unknown as EntityName<EncounterSummary>, {
                encounterId,
            });
            if (summary == null) {
                throw new PipelineException(`The session summary found no summary row for encounter ${encounterId}`);
            }
            summary.markComplete(text);
            entityManager.persist(summary);
            await entityManager.flush();
        });
    }

    /** Deletes the summary of the encounter: an invalidation replay starts from
     * an empty summary, so stale blocks never survive a model change. */
    public async deleteEncounterSummary(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) =>
            entityManager.nativeDelete('EncounterSummary' as unknown as EntityName<EncounterSummary>, { encounterId }),
        );
    }

    /** Moves every encounter under the single therapist: the re-seed keeps
     * the REFERENCES constraint valid before the stale therapist rows go. */
    public async reassignAllTo(therapistUuid: string): Promise<void> {
        await this.runWrite((entityManager) =>
            entityManager.nativeUpdate(
                Encounter,
                { therapistId: { $ne: therapistUuid } },
                { therapistId: therapistUuid },
            ),
        );
        this.logger.debug('[EncounterRepository] encounters reassigned to the seeded therapist', { therapistUuid });
    }

    /** Points the encounter at its attached patient on the unit's fork: the
     * link never overwrites a patient the encounter already carries. The
     * suggested subject travels with the link (null unless the voice stays in
     * the confirmation grey zone). */
    public async attachPatient(
        encounter: Encounter,
        patientUuid: string,
        suggestedPatientId: string | null = null,
    ): Promise<void> {
        await this.runWrite(async (entityManager) => {
            const storedEncounter = await entityManager.findOne(Encounter, { uuid: encounter.getUuid() });
            if (storedEncounter == null) {
                throw new PipelineException(`The patient attachment found no encounter ${encounter.getUuid()}`);
            }
            if (storedEncounter.getPatientId() !== null) {
                return;
            }
            storedEncounter.setPatientId(patientUuid);
            storedEncounter.setSuggestedPatientId(suggestedPatientId);
            storedEncounter.setUpdatedAt(dayjs.utc());
            entityManager.persist(storedEncounter);
            await entityManager.flush();
        });
        this.forgetCachedEntities(encounter.getUuid(), [patientUuid]);
    }

    /** « Nouveau sujet »: confirms the provisional patient of the encounter and
     * clears the proposed candidate. One serialized write unit. */
    public async confirmProvisionalPatient(encounterId: string): Promise<void> {
        const patientIds = await this.runWrite(async (entityManager) => {
            const encounter = await entityManager.findOne(Encounter, { uuid: encounterId });
            if (encounter == null) {
                throw new EncounterNotFoundException(encounterId);
            }
            const patientId = encounter.getPatientId();
            if (patientId !== null) {
                const patient = await entityManager.findOne(Patient, { uuid: patientId });
                if (patient != null && !patient.getIsConfirmed()) {
                    patient.setIsConfirmed(true);
                    patient.setUpdatedAt(dayjs.utc());
                    entityManager.persist(patient);
                }
            }
            encounter.setSuggestedPatientId(null);
            encounter.setUpdatedAt(dayjs.utc());
            entityManager.persist(encounter);
            await entityManager.flush();

            return patientId === null ? [] : [patientId];
        });
        this.forgetCachedEntities(encounterId, patientIds);
    }

    /** « C'est [Sujet] » or « Autre sujet… »: moves the encounter to the target
     * patient, folds the provisional biocode into the target's weighted unit
     * biocode when the models are compatible, and removes the provisional
     * patient once it carries no other encounter. One serialized write unit. */
    public async reassignPatientAndPruneProvisional(encounterId: string, targetPatientId: string): Promise<void> {
        const patientIds = await this.runWrite(async (entityManager) => {
            const encounter = await entityManager.findOne(Encounter, { uuid: encounterId });
            if (encounter == null) {
                throw new EncounterNotFoundException(encounterId);
            }
            const target = await entityManager.findOne(Patient, { uuid: targetPatientId });
            if (target == null) {
                throw new PatientNotFoundException(targetPatientId);
            }
            if (!target.getIsConfirmed()) {
                throw new PipelineException(
                    `The patient reassignment target ${targetPatientId} is provisional for encounter ${encounterId}`,
                );
            }
            const updatedAt = dayjs.utc();
            const provisionalPatientId = encounter.getPatientId();
            encounter.setPatientId(targetPatientId);
            encounter.setSuggestedPatientId(null);
            encounter.setUpdatedAt(updatedAt);
            entityManager.persist(encounter);

            const touchedPatientIds = [targetPatientId];
            if (provisionalPatientId !== null && provisionalPatientId !== targetPatientId) {
                const provisional = await entityManager.findOne(Patient, { uuid: provisionalPatientId });
                if (provisional != null && !provisional.getIsConfirmed()) {
                    touchedPatientIds.push(provisionalPatientId);
                    this.mergeBiocodeIfCompatible(target, provisional);
                    target.setUpdatedAt(updatedAt);
                    entityManager.persist(target);
                    const provisionalEncounters = await entityManager.find(Encounter, {
                        patientId: provisionalPatientId,
                    });
                    const hasOtherEncounter = provisionalEncounters.some(
                        (candidate) => candidate.getUuid() !== encounterId,
                    );
                    if (!hasOtherEncounter) {
                        entityManager.remove(provisional);
                    }
                }
            }
            await entityManager.flush();

            return touchedPatientIds;
        });
        this.forgetCachedEntities(encounterId, patientIds);
    }

    /** Comparable quality rows as encounter uuid -> device model, read from the
     * quality repository resolved on the same unit of work. Resolved by entity
     * name: importing the entity class here would cycle with its own repository. */
    private async findComparableDeviceModels(minSignalToNoiseDb: number): Promise<Map<string, string>> {
        const entityManager = this.getEntityManager() as unknown as {
            getRepository(name: string): EncounterAcousticQualityRepository;
        };

        return entityManager.getRepository('EncounterAcousticQuality').findComparableDeviceModels(minSignalToNoiseDb);
    }

    private forgetCachedEntities(encounterUuid: string, patientUuids: readonly string[]): void {
        const unitOfWork = this.getEntityManager().getUnitOfWork();
        const encounter = unitOfWork.tryGetById(Encounter, { uuid: encounterUuid });
        if (encounter != null) {
            unitOfWork.unsetIdentity(encounter);
        }
        for (const patientUuid of patientUuids) {
            const patient = unitOfWork.tryGetById(Patient, { uuid: patientUuid });
            if (patient != null) {
                unitOfWork.unsetIdentity(patient);
            }
        }
    }

    private mergeBiocodeIfCompatible(target: Patient, provisional: Patient): void {
        const targetBiocode = target.getBiocode();
        const provisionalBiocode = provisional.getBiocode();
        if (
            !SpeakerModelContract.isCompatible(target.getBiocodeModelVersion()) ||
            !SpeakerModelContract.isCompatible(provisional.getBiocodeModelVersion()) ||
            !Array.isArray(targetBiocode) ||
            !Array.isArray(provisionalBiocode) ||
            targetBiocode.length === 0 ||
            targetBiocode.length !== provisionalBiocode.length
        ) {
            return;
        }
        target.mergeBiocode(provisionalBiocode, provisional.getBiocodeWeight());
    }

    private async ensureExists(encounter: Encounter): Promise<void> {
        if (!(await this.exists(encounter.getUuid()))) {
            throw new EncounterNotFoundException(encounter.getUuid());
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

    private get encounterSummaryRepository(): EntityRepository<EncounterSummary> {
        return this.getEntityManager().getRepository<EncounterSummary>(
            'EncounterSummary' as unknown as EntityName<EncounterSummary>,
        );
    }

    private get logger(): AppLogger {
        return Container.get(AppLogger);
    }
}

Container.register(EncounterRepository, () => Database.getEntityManager().getRepository(Encounter));
