import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { EncounterNote } from '@/Entity/EncounterNote';
import { AbstractRepository } from './AbstractRepository';

/**
 * EncounterNoteRepository - owns the therapist's notes of each encounter: one
 * row per encounter, replaced in place on every typing session, deleted with
 * the encounter. An emptied note leaves no row behind.
 */
export class EncounterNoteRepository extends AbstractRepository<EncounterNote> {
    public async deleteByEncounter(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) => entityManager.nativeDelete(EncounterNote, { encounterId }));
    }

    public async findByEncounter(encounterId: string): Promise<EncounterNote | null> {
        return this.findOne({ encounterId });
    }

    public async saveText(encounterId: string, text: string): Promise<void> {
        if (text === '') {
            await this.deleteByEncounter(encounterId);

            return;
        }
        const saved = await this.runWrite(async (entityManager) => {
            const existing = await entityManager.findOne(EncounterNote, { encounterId });
            if (existing == null) {
                const created = new EncounterNote({ encounterId, text });
                entityManager.persist(created);
                await entityManager.flush();

                return created;
            }
            existing.applyText(text);
            entityManager.persist(existing);
            await entityManager.flush();

            return existing;
        });
        await this.getEntityManager().refresh(saved);
    }
}

Container.register(EncounterNoteRepository, () => Database.getEntityManager().getRepository(EncounterNote));
