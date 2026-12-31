import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ChecksumVerifier } from './ChecksumVerifier';
import { ModelArtifactStorage } from './ModelArtifactStorage';
import { ModelConfigResolver } from './ModelConfigResolver';
import { ErrorMessage } from '@/Exception';

/**
 * IntegrityChecker - answers whether an installed bundle still matches its install
 * hashes. Files absent from disk are ignored: their absence is the download
 * path's business, not corruption. Never runs on a healthy load.
 */
export class IntegrityChecker {
    public constructor(
        private readonly logger: AppLogger,
        private readonly artifactStorage: ModelArtifactStorage,
        private readonly checksumVerifier: ChecksumVerifier,
        private readonly configResolver: ModelConfigResolver,
    ) {}

    public async isBundleCorrupted(capability: string): Promise<boolean> {
        const config = await this.configResolver.resolve(capability);
        for (const file of config.files) {
            const local = this.artifactStorage.getFile(config, file);
            try {
                if (local.exists) {
                    await this.checksumVerifier.verify(local, file.hash);
                }
            } catch (error: unknown) {
                this.logger.warn('[IntegrityChecker] checksum mismatch on an installed artifact', {
                    capability,
                    configId: config.id,
                    message: ErrorMessage.describe(error),
                });

                return true;
            }
        }

        return false;
    }
}

Container.register(
    IntegrityChecker,
    () =>
        new IntegrityChecker(
            Container.get(AppLogger),
            Container.get(ModelArtifactStorage),
            Container.get(ChecksumVerifier),
            Container.get(ModelConfigResolver),
        ),
);
