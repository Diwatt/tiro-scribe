/**
 * TherapistRepository: session status over the therapist row.
 * Dependencies are resolved lazily from the Container (the ORM instantiates repositories itself).
 */

import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Therapist } from '@/Entity/Therapist';
import { AbstractRepository } from './AbstractRepository';

/** Access status over the therapist row: the vault opening itself is the keyfile's job. */
export enum TherapistAccessStatus {
    NoTherapist = 'no_therapist',
    /** A therapist row exists on this vault. */
    Active = 'active',
}

export class TherapistRepository extends AbstractRepository<Therapist> {
    public async findCurrent(): Promise<Therapist | null> {
        const therapist = await this.findSingle();
        this.logger.debug('[TherapistRepository] therapist query done', {
            found: therapist != null,
            uuid: therapist?.getUuid() ?? null,
        });

        return therapist;
    }

    /** Session status for startup routing: a therapist row exists or not. */
    public async getAccessStatus(): Promise<TherapistAccessStatus> {
        const therapist = await this.findSingle();
        if (therapist == null) {
            this.logger.debug('[TherapistRepository] no therapist row at all');

            return TherapistAccessStatus.NoTherapist;
        }

        this.logger.debug('[TherapistRepository] session status check', { uuid: therapist.uuid });

        return TherapistAccessStatus.Active;
    }

    private async findSingle(): Promise<Therapist | null> {
        // v7: findAll takes a single options object; findOne rejects an empty where
        const [therapist] = await this.findAll({ where: {}, limit: 1 });
        return therapist ?? null;
    }

    private get logger(): AppLogger {
        return Container.get(AppLogger);
    }


}

Container.register(TherapistRepository, () => Database.getEntityManager().getRepository(Therapist));
