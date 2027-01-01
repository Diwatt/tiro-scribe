/**
 * ModelArtifactStorage – file system side of the model artifacts: path
 * resolution, directory creation, file lookup and size, over expo-file-system.
 */

import { Directory, File, Paths } from 'expo-file-system';
import type { InferenceModelFile, ModelConfig } from '@/Api';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { FileEraser } from '@/Core/FileEraser';
import { InferenceModelDownloaderException } from '@/Exception';
import { ModelArtifact } from './Value/ModelArtifact';

export type InferenceModelFileRole = NonNullable<InferenceModelFile['role']>;

export class ModelArtifactStorage {
    public constructor(
        private readonly logger: AppLogger,
        private readonly appConfig: AppConfig,
    ) {}

    /** Creates the artifact storage directory and the config's own one if absent. */
    public async ensureDirectories(config: ModelConfig): Promise<void> {
        const subdir = this.appConfig.artifactStorageDirName;
        const modelsDir = new Directory(Paths.document, subdir);
        if (!modelsDir.exists) {
            modelsDir.create({ intermediates: true, idempotent: true });
            this.logger.debug(`Created artifact storage directory: ${modelsDir.uri}`);
        }

        const configDir = new Directory(Paths.document, subdir, config.id);
        if (!configDir.exists) {
            configDir.create({ intermediates: true, idempotent: true });
            this.logger.debug(`Created model config directory: ${configDir.uri}`);
        }
    }

    /** The File of one artifact on disk; throws InferenceModelDownloaderException
     * when the config has no id or the URL carries no filename. */
    public getFile(config: ModelConfig, file: InferenceModelFile): File {
        const filename = this.extractFilenameFromUrl(file.url);

        // Defensive check to ensure all path components are defined
        if (!config.id) {
            throw new InferenceModelDownloaderException(
                `Model configuration for capability '${config.capability}' has no id. This may indicate an API response issue.`,
            );
        }

        if (!filename) {
            throw new InferenceModelDownloaderException(
                `Failed to extract filename from URL '${file.url}' for capability '${config.capability}'`,
            );
        }

        return new File(Paths.document, this.appConfig.artifactStorageDirName, config.id, filename);
    }

    /** The bundle file declaring the role; legacy payloads without roles fall back
     * to the first file for 'model', and an empty file list throws. */
    public getFileByRole(config: ModelConfig, role: InferenceModelFileRole): InferenceModelFile {
        if (config.files.length === 0) {
            throw new InferenceModelDownloaderException(
                `Model configuration ${config.capability} (${config.id}) has no files`,
            );
        }

        const declared = config.files.find((file) => file.role === role);
        if (declared != null) {
            return declared;
        }

        if (role === 'model') {
            return config.files[0];
        }

        throw new InferenceModelDownloaderException(
            `No file with role '${role}' in model configuration ${config.capability} (${config.id})`,
        );
    }

    /** The role's artifact: a stable URI plus lazy text reads; resolves its file
     * through getFileByRole, so the same fallback and errors apply. */
    public getArtifact(config: ModelConfig, role: InferenceModelFileRole): ModelArtifact {
        const file = this.getFileByRole(config, role);
        return new ModelArtifact(this.getFile(config, file), this.getUri(config, file));
    }

    /** The absolute URI of one artifact, always starting with `file://` or `/`. */
    public getUri(config: ModelConfig, file: InferenceModelFile): string {
        let uri = this.getFile(config, file).uri;
        if (!uri.startsWith('file://') && !uri.startsWith('/')) {
            uri = this.toAbsoluteUri(uri);
        }
        return uri;
    }

    /** Erases one artifact file, tolerating its absence. */
    public erase(config: ModelConfig, file: InferenceModelFile): void {
        FileEraser.eraseIfPresent(this.getFile(config, file));
    }

    /** Whether every file of the config exists on disk; an empty file list throws. */
    public hasAllFiles(config: ModelConfig): boolean {
        if (config.files.length === 0) {
            throw new InferenceModelDownloaderException(
                `Model configuration ${config.capability} (${config.id}) has no files`,
            );
        }

        for (const file of config.files) {
            if (!this.getFile(config, file).exists) {
                return false;
            }
        }
        return true;
    }

    /** Bytes every installed model artifact takes on disk; 0 before the first download. */
    public getTotalSize(): number {
        const modelsDirectory = new Directory(Paths.document, this.appConfig.artifactStorageDirName);
        if (!modelsDirectory.exists) {
            return 0;
        }

        return modelsDirectory.size ?? 0;
    }

    /** Absolute file URI of a relative path: the single expo-file-system entry
     * point, so mocking one class covers it. */
    private toAbsoluteUri(relativePath: string): string {
        const segments = relativePath.split('/');
        const file = new File(Paths.document, ...segments);
        return file.uri;
    }

    /** The filename of a URL, percent-decoded; throws InferenceModelDownloaderException
     * when the URL is invalid or carries no filename. */
    private extractFilenameFromUrl(url: string): string {
        try {
            // grab last segment of pathname; simple and works in runtime
            const pathname = new URL(url).pathname;
            let filename = pathname.substring(pathname.lastIndexOf('/') + 1);
            if (!filename) {
                throw new InferenceModelDownloaderException(`URL "${url}" does not contain a filename`);
            }
            // Decode percent‑encoded characters (e.g. %2B → +) so the local file
            // name matches what a browser would download.  Expo's File API has
            // trouble with encoded or exotic names and may throw
            // "file doesn't exist" errors when trying to open or write to them.
            try {
                filename = decodeURIComponent(filename);
            } catch {
                // if decoding fails for some reason, just keep the raw name
            }

            return filename;
        } catch (error) {
            if (error instanceof Error) {
                throw new InferenceModelDownloaderException(
                    `Failed to extract filename from URL "${url}": ${error.message}`,
                    error,
                );
            }
            throw new InferenceModelDownloaderException(`Failed to extract filename from URL "${url}"`);
        }
    }
}

Container.register(
    ModelArtifactStorage,
    () => new ModelArtifactStorage(Container.get(AppLogger), Container.get(AppConfig)),
);
