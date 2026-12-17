import { openDatabaseAsync } from 'expo-sqlite';
import { SqlCipherConnection } from '../../src/Database/SqlCipherConnection';
import { createMockDatabase } from '../jest/mocks/expo/expo-sqlite.mock';

const RAM_KEY = 'c'.repeat(64);

const makeEncryptedMock = () => {
    const mockDb = createMockDatabase();
    const execAsync = mockDb.execAsync as jest.Mock;
    const getFirstAsync = mockDb.getFirstAsync as jest.Mock;
    getFirstAsync.mockResolvedValue({ cipher_version: '4.5.9-community' });
    (openDatabaseAsync as jest.Mock).mockResolvedValue(mockDb);

    return { mockDb, execAsync, getFirstAsync };
};

describe('SqlCipherConnection', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('applies the RAM key as the very first statement, probes the key, then verifies cipher and FTS5', async () => {
        const { mockDb, execAsync, getFirstAsync } = makeEncryptedMock();

        const database = await SqlCipherConnection.open('tiro-scribe.sqlite', RAM_KEY);

        expect(openDatabaseAsync).toHaveBeenCalledWith('tiro-scribe.sqlite', { useNewConnection: true });
        expect(execAsync).toHaveBeenNthCalledWith(1, `PRAGMA key = "x'${RAM_KEY}'"`);
        expect(getFirstAsync).toHaveBeenNthCalledWith(1, 'PRAGMA schema_version');
        expect(getFirstAsync).toHaveBeenNthCalledWith(2, 'PRAGMA cipher_version');
        expect(execAsync).toHaveBeenCalledWith(
            'CREATE VIRTUAL TABLE IF NOT EXISTS temp.fts5_probe USING fts5(content)',
        );
        expect(database).toBe(mockDb);
    });

    it('rejects DATABASE_KEY_INVALID when the key does not match the encrypted file', async () => {
        const { getFirstAsync } = makeEncryptedMock();
        getFirstAsync.mockImplementation(async (statement: string) => {
            if (statement === 'PRAGMA schema_version') {
                throw new Error('file is not a database');
            }
            return { cipher_version: '4.5.9-community' };
        });

        await expect(SqlCipherConnection.open('tiro-scribe.sqlite', RAM_KEY)).rejects.toMatchObject({
            code: 'DATABASE_KEY_INVALID',
            originalError: expect.objectContaining({ message: 'file is not a database' }),
        });
        expect(getFirstAsync).toHaveBeenCalledWith('PRAGMA schema_version');
        expect(getFirstAsync).not.toHaveBeenCalledWith('PRAGMA cipher_version');
    });

    it('rejects DATABASE_KEY_INVALID on a stale encrypted file before any ORM bootstrap can hang', async () => {
        const { getFirstAsync } = makeEncryptedMock();
        getFirstAsync.mockRejectedValue(new Error('file is not a database'));

        await expect(SqlCipherConnection.open('tiro-scribe.sqlite', RAM_KEY)).rejects.toMatchObject({
            name: 'DatabaseException',
            code: 'DATABASE_KEY_INVALID',
        });
    });

    it('rejects DATABASE_NOT_ENCRYPTED when the cipher is not active', async () => {
        const { getFirstAsync } = makeEncryptedMock();
        getFirstAsync.mockResolvedValue(null);

        await expect(SqlCipherConnection.open('tiro-scribe.sqlite', RAM_KEY)).rejects.toMatchObject({
            code: 'DATABASE_NOT_ENCRYPTED',
        });
    });

    it('rejects DATABASE_FTS5_UNAVAILABLE when the fts5 probe fails', async () => {
        const { execAsync } = makeEncryptedMock();
        execAsync.mockImplementation(async (sql: string) => {
            if (sql.includes('fts5_probe')) {
                throw new Error('no such module: fts5');
            }
        });

        await expect(SqlCipherConnection.open('tiro-scribe.sqlite', RAM_KEY)).rejects.toMatchObject({
            code: 'DATABASE_FTS5_UNAVAILABLE',
        });
    });
});
