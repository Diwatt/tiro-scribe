import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { VaultAlreadyPresentException } from '@/Exception';
import { BiometricKeyVault, DatabaseKeyfileStore, type VaultBackupExclusion } from '@/Security';
import { VaultFileState, VaultFileStore } from '@/ViewModel/Start/VaultFileStore';

jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => ({ randomKey: jest.fn(() => 'fresh-ram-key') })),
    },
}));

jest.mock('@/Database/Database', () => ({
    Database: { initialize: jest.fn() },
}));

jest.mock('@/Database/SqlCipherConnection', () => ({
    SqlCipherConnection: {
        exists: jest.fn(),
        deleteDatabaseFiles: jest.fn(),
    },
}));

describe(VaultFileStore, () => {
    const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
    const mockKeyfile = { exists: jest.fn(), read: jest.fn(), delete: jest.fn() } as unknown as DatabaseKeyfileStore;
    const mockAppConfig = { databaseName: 'tiro-scribe.sqlite' } as AppConfig;
    const mockBiometricVault = { delete: jest.fn(async () => undefined) } as unknown as BiometricKeyVault;
    const mockBackupExclusion = {
        excludeVaultFiles: jest.fn(async (): Promise<void> => undefined),
    } as unknown as VaultBackupExclusion;

    const createLifecycle = (): VaultFileStore =>
        new VaultFileStore(mockKeyfile, mockAppConfig, mockLogger, mockBiometricVault, mockBackupExclusion);

    beforeEach(() => {
        jest.clearAllMocks();
        mockKeyfile.exists = jest.fn().mockResolvedValue(false);
        jest.mocked(SqlCipherConnection.exists).mockResolvedValue(false);
    });

    describe('getFileState', () => {
        it('classifies a coherent vault as present', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(true);

            expect(await createLifecycle().getFileState()).toBe(VaultFileState.Present);
        });

        it('reads an empty disk as absent', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(false);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(false);

            expect(await createLifecycle().getFileState()).toBe(VaultFileState.Absent);
        });

        it('reads a database without its keyfile as a setup interruption', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(false);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(true);

            expect(await createLifecycle().getFileState()).toBe(VaultFileState.SetupInterrupted);
        });

        it('reads a keyfile without its database as a keyfile orphan', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(false);

            expect(await createLifecycle().getFileState()).toBe(VaultFileState.KeyfileOrphan);
        });
    });

    describe('createVault', () => {
        it('initializes the database with a fresh RAM-held key', async () => {
            await createLifecycle().createVault();

            expect(Database.initialize).toHaveBeenCalledWith(
                expect.objectContaining({ dbKey: 'fresh-ram-key' }),
            );
            expect(mockBackupExclusion.excludeVaultFiles).toHaveBeenCalledTimes(1);
        });

        it('refuses to create a vault when a keyfile already exists', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);

            await expect(createLifecycle().createVault()).rejects.toBeInstanceOf(VaultAlreadyPresentException);
            expect(Database.initialize).not.toHaveBeenCalled();
            expect(mockBackupExclusion.excludeVaultFiles).not.toHaveBeenCalled();
            expect(mockLogger.error).toHaveBeenCalled();
        });

        it('refuses to create a vault when the database file already exists', async () => {
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(true);

            await expect(createLifecycle().createVault()).rejects.toBeInstanceOf(VaultAlreadyPresentException);
            expect(Database.initialize).not.toHaveBeenCalled();
            expect(mockLogger.error).toHaveBeenCalled();
        });

        it('creates a new vault after an explicit reset wiped the existing files', async () => {
            jest.mocked(SqlCipherConnection.exists).mockResolvedValueOnce(true);

            const lifecycle = createLifecycle();
            await expect(lifecycle.createVault()).rejects.toBeInstanceOf(VaultAlreadyPresentException);
            expect(Database.initialize).not.toHaveBeenCalled();

            await lifecycle.resetVaultFiles();

            expect(SqlCipherConnection.deleteDatabaseFiles).toHaveBeenCalledWith('tiro-scribe.sqlite');
            expect(mockKeyfile.delete).toHaveBeenCalledTimes(1);

            await lifecycle.createVault();

            expect(Database.initialize).toHaveBeenCalledTimes(1);
        });
    });

    describe('excludeVaultFiles', () => {
        it('keeps an existing vault out of the device backups', async () => {
            await createLifecycle().excludeVaultFiles();

            expect(mockBackupExclusion.excludeVaultFiles).toHaveBeenCalledTimes(1);
        });
    });

    describe('resetVaultFiles', () => {
        it('deletes the database files and the keyfile leftovers', async () => {
            await createLifecycle().resetVaultFiles();

            expect(SqlCipherConnection.deleteDatabaseFiles).toHaveBeenCalledWith('tiro-scribe.sqlite');
            expect(mockKeyfile.delete).toHaveBeenCalledTimes(1);
        });

        it('deletes the biometric key the keyfile points at before deleting it', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            mockKeyfile.read = jest.fn().mockResolvedValue({
                version: 1,
                slots: {
                    password: { salt: 'scribe_dbkey_password_thera-uuid-1', encrypted: 'x' },
                    recovery: { salt: 'scribe_dbkey_recovery_thera-uuid-1', encrypted: 'x' },
                    biometry: { alias: 'scribe_biometry_alias-1', encrypted: 'x' },
                },
            });

            await createLifecycle().resetVaultFiles();

            expect(mockBiometricVault.delete).toHaveBeenCalledWith('scribe_biometry_alias-1');
            const purgeOrder = (mockBiometricVault.delete as jest.Mock).mock.invocationCallOrder[0] ?? -1;
            const deleteOrder = (mockKeyfile.delete as jest.Mock).mock.invocationCallOrder[0] ?? -1;
            expect(purgeOrder).toBeLessThan(deleteOrder);
        });

        it('still wipes everything when the keyfile is unreadable', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            mockKeyfile.read = jest.fn().mockRejectedValue(new Error('corrupt keyfile'));

            await expect(createLifecycle().resetVaultFiles()).resolves.toBeUndefined();

            expect(mockBiometricVault.delete).not.toHaveBeenCalled();
            expect(SqlCipherConnection.deleteDatabaseFiles).toHaveBeenCalledWith('tiro-scribe.sqlite');
            expect(mockKeyfile.delete).toHaveBeenCalledTimes(1);
        });
    });

    it('resolves its collaborators from the container', () => {
        expect(() => Container.get(VaultFileStore)).not.toThrow();
    });
});
