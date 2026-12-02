const mockFileSizes = new Map<string, number>();

jest.mock('expo-file-system', () => {
    class MockFile {
        public readonly uri: string;

        public constructor(...segments: Array<string | { uri: string }>) {
            this.uri = segments
                .map((segment) => (typeof segment === 'string' ? segment : segment.uri.replace(/\/$/, '')))
                .join('/');
        }

        public get exists(): boolean {
            return mockFileSizes.has(this.uri);
        }

        public get size(): number {
            return mockFileSizes.get(this.uri) ?? 0;
        }
    }

    return { File: MockFile, Paths: { document: { uri: 'file:///documents/' } } };
});

import { SqlCipherConnection } from '../../src/Database/SqlCipherConnection';

const DATABASE_URI = 'file:///documents/SQLite/tiro-scribe.sqlite';

describe('SqlCipherConnection.getDiskSizeOf', () => {
    beforeEach(() => {
        mockFileSizes.clear();
    });

    it('sums the database file and its WAL/SHM sidecars', () => {
        mockFileSizes.set(DATABASE_URI, 4_000);
        mockFileSizes.set(`${DATABASE_URI}-wal`, 600);
        mockFileSizes.set(`${DATABASE_URI}-shm`, 32);

        expect(SqlCipherConnection.getDiskSizeOf('tiro-scribe.sqlite')).toBe(4_632);
    });

    it('weighs a missing sidecar as 0', () => {
        mockFileSizes.set(DATABASE_URI, 4_000);

        expect(SqlCipherConnection.getDiskSizeOf('tiro-scribe.sqlite')).toBe(4_000);
    });
});
