import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import { AbstractRepository } from './AbstractRepository';

/**
 * EncounterAcousticQualityRepository - owns the session acoustic quality row of
 * the prosody step: one row per encounter. A replay updates the row in place in
 * one serialized write, so a crash never duplicates it nor keeps a stale value.
 */
export class EncounterAcousticQualityRepository extends AbstractRepository<EncounterAcousticQuality> {
    public async deleteByEncounter(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) =>
            entityManager.nativeDelete(EncounterAcousticQuality, { encounterId }),
        );
    }

    public async findByEncounter(encounterId: string): Promise<EncounterAcousticQuality | null> {
        return this.findOne({ encounterId });
    }

    /** The comparable quality rows as encounter uuid -> device model: speech-over-noise
     * at or above the floor, on a named device. */
    public async findComparableDeviceModels(minSignalToNoiseDb: number): Promise<Map<string, string>> {
        const qualities = await this.find({
            signalToNoiseDb: { $gte: minSignalToNoiseDb },
            deviceModel: { $ne: '' },
        });

        return new Map(qualities.map((quality) => [quality.getEncounterId(), quality.getDeviceModel()]));
    }

    /** Persists the encounter's quality row, updating the stored one in place. */
    public async save(quality: EncounterAcousticQuality): Promise<void> {
        const saved = await this.runWrite(async (entityManager) => {
            const existing = await entityManager.findOne(EncounterAcousticQuality, {
                encounterId: quality.getEncounterId(),
            });
            if (existing == null) {
                entityManager.persist(quality);
                await entityManager.flush();

                return quality;
            }
            existing.applyQuality(quality);
            entityManager.persist(existing);
            await entityManager.flush();

            return existing;
        });
        this.getEntityManager().getUnitOfWork().unsetIdentity(saved);
    }
}

Container.register(EncounterAcousticQualityRepository, () =>
    Database.getEntityManager().getRepository(EncounterAcousticQuality),
);
