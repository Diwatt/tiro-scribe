import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { VaultAlreadyPresentException } from '@/Exception';
import { DatabaseKeyfile } from '@/Security';
import { AppStartup } from '@/State/AppStartup';
import { VaultBootRoute, VaultGate, VaultOrphanState } from '@/State/Start/VaultGate';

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

describe(VaultGate, () => {
    const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
    const mockKeyfile = { exists: jest.fn(), delete: jest.fn() } as unknown as DatabaseKeyfile;
    const mockAppConfig = { databaseName: 'tiro-scribe.sqlite' } as AppConfig;
    const mockOrchestrator = { run: jest.fn() } as unknown as AppStartup;

    const createGate = (): VaultGate => new VaultGate(mockKeyfile, mockAppConfig, mockOrchestrator, mockLogger);

    beforeEach(() => {
        jest.clearAllMocks();
        mockKeyfile.exists = jest.fn().mockResolvedValue(false);
        jest.mocked(SqlCipherConnection.exists).mockResolvedValue(false);
    });

    describe('getBootRoute', () => {
        it('routes to unlock when the keyfile and the database are both present', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(true);

            expect(await createGate().getBootRoute()).toBe(VaultBootRoute.Unlock);
        });

        it('routes to first install when nothing is on disk', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(false);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(false);

            expect(await createGate().getBootRoute()).toBe(VaultBootRoute.FirstInstall);
        });

        it('routes to recovery for a database without its keyfile (setup killed mid-onboarding)', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(false);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(true);

            const gate = createGate();
            expect(await gate.getBootRoute()).toBe(VaultBootRoute.Recovery);
            expect(gate.getOrphanState()).toBe(VaultOrphanState.SetupInterrupted);
        });

        it('routes to recovery for a keyfile without its database', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(false);

            const gate = createGate();
            expect(await gate.getBootRoute()).toBe(VaultBootRoute.Recovery);
            expect(gate.getOrphanState()).toBe(VaultOrphanState.KeyfileOrphan);
        });

        it('reports no orphan state when the vault is coherent', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(true);

            const gate = createGate();
            expect(await gate.getBootRoute()).toBe(VaultBootRoute.Unlock);
            expect(gate.getOrphanState()).toBeNull();
        });
    });

    describe('createVault', () => {
        it('initializes the database with a fresh RAM-held key and runs the orchestrator', async () => {
            await createGate().createVault();

            expect(Database.initialize).toHaveBeenCalledWith(
                expect.objectContaining({ dbKey: 'fresh-ram-key' }),
            );
            expect(mockOrchestrator.run).toHaveBeenCalledTimes(1);
        });

        it('refuses to create a vault when a keyfile already exists', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);

            await expect(createGate().createVault()).rejects.toBeInstanceOf(VaultAlreadyPresentException);
            expect(Database.initialize).not.toHaveBeenCalled();
            expect(mockOrchestrator.run).not.toHaveBeenCalled();
            expect(mockLogger.error).toHaveBeenCalled();
        });

        it('refuses to create a vault when the database file already exists', async () => {
            jest.mocked(SqlCipherConnection.exists).mockResolvedValue(true);

            await expect(createGate().createVault()).rejects.toBeInstanceOf(VaultAlreadyPresentException);
            expect(Database.initialize).not.toHaveBeenCalled();
            expect(mockOrchestrator.run).not.toHaveBeenCalled();
            expect(mockLogger.error).toHaveBeenCalled();
        });

        it('creates a new vault after an explicit reset wiped the existing files', async () => {
            jest.mocked(SqlCipherConnection.exists).mockResolvedValueOnce(true);

            const gate = createGate();
            await expect(gate.createVault()).rejects.toBeInstanceOf(VaultAlreadyPresentException);
            expect(Database.initialize).not.toHaveBeenCalled();

            await gate.resetVaultFiles();

            expect(SqlCipherConnection.deleteDatabaseFiles).toHaveBeenCalledWith('tiro-scribe.sqlite');
            expect(mockKeyfile.delete).toHaveBeenCalledTimes(1);

            await gate.createVault();

            expect(Database.initialize).toHaveBeenCalledTimes(1);
            expect(mockOrchestrator.run).toHaveBeenCalledTimes(1);
        });
    });

    describe('resetVaultFiles', () => {
        it('deletes the database files and the keyfile leftovers', async () => {
            await createGate().resetVaultFiles();

            expect(SqlCipherConnection.deleteDatabaseFiles).toHaveBeenCalledWith('tiro-scribe.sqlite');
            expect(mockKeyfile.delete).toHaveBeenCalledTimes(1);
        });
    });

    it('resolves its collaborators from the container', () => {
        expect(() => Container.get(VaultGate)).not.toThrow();
    });
});
