/**
 * TherapistRepository: session status over the therapist row and MasterKeyVault.
 * Dependencies are resolved lazily from the Container (the ORM instantiates repositories itself).
 */

import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Therapist } from '@/Entity/Therapist';
import { MasterKeyVault, VaultKeyPresence } from '@/Security/MasterKeyVault';
import { AbstractRepository } from './AbstractRepository';

/** Access status over the therapist row and the keychain: routing must never
    treat an inaccessible keychain as a missing therapist. */
export enum TherapistAccessStatus {
    NoTherapist = 'no_therapist',
    /** Therapist row and keychain key both present. */
    Active = 'active',
    /** Therapist on file but the key is gone from an accessible keychain (backup restored, keychain wiped): restore by password or recovery code, never onboard a new vault. */
    KeyMissing = 'key_missing',
    /** The keychain is unreadable (reboot before first unlock, device asleep). */
    VaultInaccessible = 'vault_inaccessible',
}

export class TherapistRepository extends AbstractRepository<Therapist> {
    public async findCurrent(): Promise<Therapist | undefined> {
        const therapist = await this.findSingle();
        this.logger.debug('[TherapistRepository] therapist query done', {
            found: therapist != null,
            uuid: therapist?.getUuid() ?? null,
        });

        return therapist ?? undefined;
    }

    /** Session status for startup routing; distinguishes a missing key from an unreachable keychain. */
    public async getAccessStatus(): Promise<TherapistAccessStatus> {
        const therapist = await this.findSingle();
        if (therapist == null) {
            this.logger.debug('[TherapistRepository] no therapist row at all');

            return TherapistAccessStatus.NoTherapist;
        }

        const presence = await this.vault.getKeyPresence(therapist.uuid);
        this.logger.debug('[TherapistRepository] session status check', {
            uuid: therapist.uuid,
            presence,
        });
        if (presence === VaultKeyPresence.VaultInaccessible) {
            return TherapistAccessStatus.VaultInaccessible;
        }

        return presence === VaultKeyPresence.Present ? TherapistAccessStatus.Active : TherapistAccessStatus.KeyMissing;
    }

    private async findSingle(): Promise<Therapist | null> {
        // v7: findAll takes a single options object; findOne rejects an empty where
        const [therapist] = await this.findAll({ where: {}, limit: 1 });
        return therapist ?? null;
    }

    private get logger(): AppLogger {
        return Container.get(AppLogger);
    }

    private get vault(): MasterKeyVault {
        return Container.get(MasterKeyVault);
    }
}

Container.register(TherapistRepository, () => Database.getEntityManager().getRepository(Therapist));
