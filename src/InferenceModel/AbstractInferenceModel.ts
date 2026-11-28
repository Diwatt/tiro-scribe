import type { AppLogger } from '@/Core/AppLogger';
import { ModelUnavailableException } from '@/Exception';
import type { ExecuTorchRuntime } from './ExecuTorch';
import { ExecuTorchBundle } from './ExecuTorch';
import type { Downloader } from './Installation/Downloader';

/**
 * AbstractInferenceModel – Lifecycle only. Every capability owns its inference engine
 * end to end (self-managed): download, program hydration, artifact reads,
 * execution and disposal flow through its ExecuTorchBundle; subclasses
 * provide the pipeline (loadBundle, releaseBundle) and run().
 */
export abstract class AbstractInferenceModel {
    protected readonly bundle: ExecuTorchBundle;
    private isInitialized = false;

    protected constructor(
        capability: string,
        protected readonly downloader: Downloader,
        executorch: ExecuTorchRuntime,
        protected readonly logger: AppLogger,
    ) {
        this.bundle = new ExecuTorchBundle(capability, downloader, executorch);
    }

    public async initialize(): Promise<void> {
        if (this.isInitialized) {
            return;
        }

        try {
            await this.bundle.ensureDownloaded();
            await this.loadBundle();
            this.isInitialized = true;
            this.logger.debug(`[${this.bundle.getCapability()}] Model initialized`);
        } catch (error) {
            this.logger.error(`[${this.bundle.getCapability()}] Failed to initialize`, { error });
            // a load that failed on installed files re-checksums them once: a
            // corrupted bundle is erased, re-downloaded by the installer and
            // the case falls back to plain unavailable (the job waits, no
            // retry consumed); an intact bundle leaves the error untouched (the
            // processing backoff applies)
            if (await this.downloader.isBundleCorrupted(this.bundle.getCapability())) {
                await this.downloader.reinstall(this.bundle.getCapability());
                throw new ModelUnavailableException(
                    `The ${this.bundle.getCapability()} artifacts failed checksum verification: erased, re-downloading`,
                    error instanceof Error ? error : undefined,
                    this.bundle.getCapability(),
                );
            }
            throw error;
        }
    }

    public async dispose(): Promise<void> {
        try {
            await this.bundle.disposeAll();
            this.releaseBundle();
            this.isInitialized = false;
            this.logger.debug(`[${this.bundle.getCapability()}] Model disposed`);
        } catch (error) {
            this.logger.error(`[${this.bundle.getCapability()}] Error during dispose`, { error });
        }
    }

    public async isReady(): Promise<boolean> {
        return this.isInitialized;
    }

    protected abstract loadBundle(): Promise<void>;

    protected abstract releaseBundle(): void;
}
