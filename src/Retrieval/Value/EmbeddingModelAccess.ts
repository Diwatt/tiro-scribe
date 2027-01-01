import type { ModelConfigResolver } from '@/InferenceModel';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelCache, SystemDeviceStateReader } from '@/Pipeline';

/**
 * EmbeddingModelAccess - the collaborators that make the embedding model
 * available: install lookup, download, cache loading and device memory.
 */
export class EmbeddingModelAccess {
    public constructor(
        public readonly downloader: Downloader,
        public readonly modelConfigResolver: ModelConfigResolver,
        public readonly modelCache: ModelCache,
        public readonly deviceStateReader: SystemDeviceStateReader,
    ) {}
}
