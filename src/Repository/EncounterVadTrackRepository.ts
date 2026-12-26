import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { EncounterVadTrack } from '@/Entity/EncounterVadTrack';
import { PipelineException } from '@/Exception';
import { VadProbabilityTrack } from '@/Pipeline/Cut/Value/VadProbabilityTrack';
import { AbstractRepository } from './AbstractRepository';

/**
 * EncounterVadTrackRepository - owns the persisted vad probability track: one
 * row per encounter, replaced in place on a replay so a crash never stacks a
 * second row, deleted with the encounter and on a vad invalidation replay.
 */
export class EncounterVadTrackRepository extends AbstractRepository<EncounterVadTrack> {
    public async deleteByEncounter(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) => entityManager.nativeDelete(EncounterVadTrack, { encounterId }));
    }

    public async findByEncounter(encounterId: string): Promise<EncounterVadTrack | null> {
        return this.findOne({ encounterId });
    }

    /** The stored track when it carries the given VAD model version, null on
     * legacy rows or a version mismatch (the caller falls back to running the VAD). */
    public async findTrack(encounterId: string, modelVersion: string): Promise<VadProbabilityTrack | null> {
        const stored = await this.findByEncounter(encounterId);
        if (stored == null || stored.getModelVersion() !== modelVersion) {
            return null;
        }
        const track = VadProbabilityTrack.fromBase64(stored.getProbabilitiesBase64());
        if (track.getNbFrames() !== stored.getNbFrames()) {
            throw new PipelineException(
                `Stored vad track of encounter ${encounterId} declares ${stored.getNbFrames()} frames but holds ${track.getNbFrames()}`,
            );
        }

        return track;
    }

    public async save(encounterId: string, modelVersion: string, track: VadProbabilityTrack): Promise<void> {
        const nbFrames = track.getNbFrames();
        const probabilitiesBase64 = track.toBase64();
        const saved = await this.runWrite(async (entityManager) => {
            const existing = await entityManager.findOne(EncounterVadTrack, { encounterId });
            if (existing == null) {
                const created = new EncounterVadTrack({ encounterId, modelVersion, nbFrames, probabilitiesBase64 });
                entityManager.persist(created);
                await entityManager.flush();

                return created;
            }
            existing.applyTrack(modelVersion, nbFrames, probabilitiesBase64);
            entityManager.persist(existing);
            await entityManager.flush();

            return existing;
        });
        this.getEntityManager().getUnitOfWork().unsetIdentity(saved);
    }
}

Container.register(EncounterVadTrackRepository, () =>
    Database.getEntityManager().getRepository(EncounterVadTrack),
);
