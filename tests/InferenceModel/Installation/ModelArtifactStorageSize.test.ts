const mockDirectorySizes = new Map<string, number | null>();

jest.mock('expo-file-system', () => {
    class MockDirectory {
        public readonly uri: string;

        public constructor(...segments: Array<string | { uri: string }>) {
            this.uri = segments
                .map((segment) => (typeof segment === 'string' ? segment : segment.uri.replace(/\/$/, '')))
                .join('/');
        }

        public get exists(): boolean {
            return mockDirectorySizes.has(this.uri);
        }

        public get size(): number | null {
            return mockDirectorySizes.get(this.uri) ?? null;
        }
    }

    return { Directory: MockDirectory, File: class {}, Paths: { document: { uri: 'file:///documents/' } } };
});

import type { AppConfig } from '@/Core/AppConfig';
import type { AppLogger } from '@/Core/AppLogger';
import { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';

const ARTIFACTS_URI = 'file:///documents/artifacts';

const createStorage = (): ModelArtifactStorage =>
    new ModelArtifactStorage({ debug: jest.fn() } as unknown as AppLogger, {
        artifactStorageDirName: 'artifacts',
    } as AppConfig);

describe('ModelArtifactStorage.getTotalSize', () => {
    beforeEach(() => {
        mockDirectorySizes.clear();
    });

    it('reads the size of the whole artifacts directory', () => {
        mockDirectorySizes.set(ARTIFACTS_URI, 812_000_000);

        expect(createStorage().getTotalSize()).toBe(812_000_000);
    });

    it('is 0 before the first download created the directory', () => {
        expect(createStorage().getTotalSize()).toBe(0);
    });

    it('is 0 when the directory size cannot be read', () => {
        mockDirectorySizes.set(ARTIFACTS_URI, null);

        expect(createStorage().getTotalSize()).toBe(0);
    });
});
