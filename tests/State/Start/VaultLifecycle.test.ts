import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { VaultAlreadyPresentException } from '@/Exception';
import { DatabaseKeyfileStore } from '@/Security';
import { VaultFileState, VaultLifecycle } from '@/State/Start/VaultLifecycle';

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

describe(VaultLifecycle, () => {
    const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
    const mockKeyfile = { exists: jest.fn(), delete: jest.fn() } as unknown as DatabaseKeyfileStore;
    const mockAppConfig = { databaseName: 'tiro-scribe.sqlite' } as AppConfig;

    const createLifecycle = (): VaultLifecycle => new VaultLifecycle(mockKeyfile, mockAppConfig, mockLogger);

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
        });

        it('refuses to create a vault when a keyfile already exists', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);

            await expect(createLifecycle().createVault()).rejects.toBeInstanceOf(VaultAlreadyPresentException);
            expect(Database.initialize).not.toHaveBeenCalled();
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

    describe('resetVaultFiles', () => {
        it('deletes the database files and the keyfile leftovers', async () => {
            await createLifecycle().resetVaultFiles();

            expect(SqlCipherConnection.deleteDatabaseFiles).toHaveBeenCalledWith('tiro-scribe.sqlite');
            expect(mockKeyfile.delete).toHaveBeenCalledTimes(1);
        });
    });

    it('resolves its collaborators from the container', () => {
        expect(() => Container.get(VaultLifecycle)).not.toThrow();
    });
});
