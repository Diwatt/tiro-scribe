import * as SecureStore from 'expo-secure-store';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { InvalidMasterKeyException, VaultInaccessibleException } from '@/Exception';

/** Presence of the master key in the keychain, distinct from an unreachable keychain. */
export enum VaultKeyPresence {
    Present = 'present',
    Absent = 'absent',
    /** The keychain itself is unreadable (reboot before first unlock, device asleep): the key state is unknown. */
    VaultInaccessible = 'vault_inaccessible',
}

/**
 * MasterKeyVault – Manages the lifecycle of the decrypted master key in
 * SecureStore. The keychain is OS-gated (« accessible after first unlock »):
 * right after a reboot, or while the device sleeps during night processing,
 * reads fail. getKeyPresence reports VaultInaccessible and load throws
 * VaultInaccessibleException instead of pretending the key is absent.
 */
export class MasterKeyVault {
    private static readonly KEY_PREFIX = 'scribe_master_';

    public async getKeyPresence(uuid: string): Promise<VaultKeyPresence> {
        const key = MasterKeyVault.KEY_PREFIX + uuid;
        try {
            const value = await SecureStore.getItemAsync(key);

            return value != null && value.length > 0 ? VaultKeyPresence.Present : VaultKeyPresence.Absent;
        } catch (error: unknown) {
            this.logger.warn('[MasterKeyVault] keychain read failed', {
                message: error instanceof Error ? error.message : String(error),
            });

            return VaultKeyPresence.VaultInaccessible;
        }
    }

    public async load(uuid: string): Promise<string> {
        let value: string | null;
        try {
            value = await SecureStore.getItemAsync(MasterKeyVault.KEY_PREFIX + uuid);
        } catch (error: unknown) {
            this.logger.warn('[MasterKeyVault] keychain read failed', {
                message: error instanceof Error ? error.message : String(error),
            });
            throw new VaultInaccessibleException(
                'Master key unreadable: the keychain is temporarily inaccessible.',
                error instanceof Error ? error : undefined,
            );
        }
        if (value == null || value.length === 0) {
            throw new InvalidMasterKeyException('Master key unavailable. Unlock with password or recovery code.');
        }

        return value;
    }

    public async save(uuid: string, key: string): Promise<void> {
        await SecureStore.setItemAsync(MasterKeyVault.KEY_PREFIX + uuid, key);
    }

    /** Removes the entry if present; an absent entry is not an error. */
    public async delete(uuid: string): Promise<void> {
        try {
            await SecureStore.deleteItemAsync(MasterKeyVault.KEY_PREFIX + uuid);
        } catch (error: unknown) {
            this.logger.warn('[MasterKeyVault] delete failed', {
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }

    private get logger(): AppLogger {
        return Container.get(AppLogger);
    }
}

Container.register(MasterKeyVault, () => new MasterKeyVault());
