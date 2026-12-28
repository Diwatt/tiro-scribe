const mockFileSizes = new Map<string, number>();

jest.mock('expo-file-system', () => {
    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            return mockFileSizes.has(this.uri);
        }

        public get size(): number {
            return mockFileSizes.get(this.uri) ?? 0;
        }
    }

    return { File: MockFile };
});

jest.mock('@/Database/SqlCipherConnection', () => ({
    SqlCipherConnection: { getDiskSizeOf: jest.fn(() => 2_000) },
}));

jest.mock('@/Core/Container', () => ({
    Container: { register: jest.fn(), get: jest.fn(() => undefined) },
}));

import type { AppConfig } from '@/Core/AppConfig';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { Encounter } from '@/Entity';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { StorageFootprintReader } from '@/Service/StorageFootprintReader';

const makeStorageFootprintReader = (encounters: Encounter[]): StorageFootprintReader =>
    new StorageFootprintReader(
        { listAll: jest.fn().mockResolvedValue(encounters) } as unknown as EncounterRepository,
        { getTotalSize: jest.fn(() => 500_000) } as unknown as ModelArtifactStorage,
        { databaseName: 'tiro-scribe.sqlite' } as AppConfig,
    );

describe('StorageFootprintReader.measure', () => {
    beforeEach(() => {
        mockFileSizes.clear();
    });

    it('measures the encrypted audio, the database and the models', async () => {
        mockFileSizes.set('file:///documents/a.dat', 300);
        mockFileSizes.set('file:///documents/b.dat', 700);
        const encounters = [
            new Encounter({ therapistId: 'therapist-1', encryptedAudioPaths: ['/documents/a.dat'] }),
            new Encounter({ therapistId: 'therapist-1', encryptedAudioPaths: ['file:///documents/b.dat'] }),
        ];

        const storageFootprint = await makeStorageFootprintReader(encounters).measure();

        expect(storageFootprint.audioBytes).toBe(1_000);
        expect(storageFootprint.databaseBytes).toBe(2_000);
        expect(storageFootprint.modelBytes).toBe(500_000);
        expect(SqlCipherConnection.getDiskSizeOf).toHaveBeenCalledWith('tiro-scribe.sqlite');
    });

    it('weighs an already shredded recording as 0', async () => {
        const encounters = [new Encounter({ therapistId: 'therapist-1', encryptedAudioPaths: ['/documents/shredded.dat'] })];

        const storageFootprint = await makeStorageFootprintReader(encounters).measure();

        expect(storageFootprint.audioBytes).toBe(0);
    });
});
