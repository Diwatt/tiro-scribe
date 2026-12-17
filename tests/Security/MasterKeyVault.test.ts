import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { InvalidMasterKeyException, VaultInaccessibleException } from '@/Exception';
import { MasterKeyVault, VaultKeyPresence } from '@/Security/MasterKeyVault';
import * as SecureStore from 'expo-secure-store';

const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };

describe('MasterKeyVault', () => {
    const uuid = 'therapist-uuid-1';
    const vault = new MasterKeyVault();

    beforeEach(() => {
        Container.register(AppLogger as never, () => mockLogger as never, true);
        (SecureStore.getItemAsync as jest.Mock).mockReset();
        (SecureStore.setItemAsync as jest.Mock).mockReset();
    });

    it('reports Present when the keychain holds a non-empty key', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockResolvedValue('master-key');

        expect(await vault.getKeyPresence(uuid)).toBe(VaultKeyPresence.Present);
    });

    it('reports Absent when the keychain holds nothing', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);

        expect(await vault.getKeyPresence(uuid)).toBe(VaultKeyPresence.Absent);
    });

    it('reports VaultInaccessible and warns when the keychain read fails', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockRejectedValue(new Error('keychain locked'));

        expect(await vault.getKeyPresence(uuid)).toBe(VaultKeyPresence.VaultInaccessible);
        expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('reports Present again once the keychain answers, with no write in between (session intact)', async () => {
        (SecureStore.getItemAsync as jest.Mock)
            .mockRejectedValueOnce(new Error('keychain locked'))
            .mockResolvedValueOnce('master-key');

        expect(await vault.getKeyPresence(uuid)).toBe(VaultKeyPresence.VaultInaccessible);
        expect(await vault.getKeyPresence(uuid)).toBe(VaultKeyPresence.Present);
        expect(SecureStore.setItemAsync as jest.Mock).not.toHaveBeenCalled();
    });

    it('load returns the key when present', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockResolvedValue('master-key');

        expect(await vault.load(uuid)).toBe('master-key');
    });

    it('load throws InvalidMasterKeyException when the key is absent from an accessible keychain', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);

        await expect(vault.load(uuid)).rejects.toBeInstanceOf(InvalidMasterKeyException);
    });

    it('load throws VaultInaccessibleException when the keychain is unreachable', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockRejectedValue(new Error('keychain locked'));

        await expect(vault.load(uuid)).rejects.toBeInstanceOf(VaultInaccessibleException);
        expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('save stores the key under the uuid-scoped entry', async () => {
        await vault.save(uuid, 'master-key');

        expect(SecureStore.setItemAsync as jest.Mock).toHaveBeenCalledWith('scribe_master_therapist-uuid-1', 'master-key');
    });

    it('delete removes the uuid-scoped entry', async () => {
        (SecureStore.deleteItemAsync as jest.Mock).mockResolvedValue(undefined);

        await vault.delete(uuid);

        expect(SecureStore.deleteItemAsync as jest.Mock).toHaveBeenCalledWith('scribe_master_therapist-uuid-1');
    });

    it('delete tolerates a keychain failure instead of throwing', async () => {
        (SecureStore.deleteItemAsync as jest.Mock).mockRejectedValue(new Error('keychain locked'));

        await expect(vault.delete(uuid)).resolves.toBeUndefined();
        expect(mockLogger.warn).toHaveBeenCalled();
    });
});
