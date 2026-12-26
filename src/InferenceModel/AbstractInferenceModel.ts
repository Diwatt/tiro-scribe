import type { AppLogger } from '@/Core/AppLogger';
import { ModelDownloadBlockedException, ModelUnavailableException } from '@/Exception';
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
            // a load failure on installed files re-checksums them once: a corrupted
            // bundle is erased and re-downloaded, so the case waits as unavailable;
            // an intact bundle keeps its error (the processing backoff applies)
            if (await this.hasStartedCorruptionRepair()) {
                throw new ModelUnavailableException(
                    `The ${this.bundle.getCapability()} artifacts failed checksum verification: erased, re-downloading`,
                    error instanceof Error ? error : undefined,
                    this.bundle.getCapability(),
                );
            }
            // the catalogue could not be reached: the model waits for the network
            // instead of failing the job, and resumes on the next grant
            if (error instanceof ModelDownloadBlockedException) {
                throw new ModelUnavailableException(
                    `The ${this.bundle.getCapability()} model is unavailable until the network allows the catalogue`,
                    error,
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

    /** The integrity check is best effort: an unreachable catalogue leaves the
     * bundle unverified and never masks the failure that triggered the check. */
    private async hasStartedCorruptionRepair(): Promise<boolean> {
        try {
            return await this.downloader.repairIfCorrupted(this.bundle.getCapability());
        } catch (error) {
            this.logger.warn(`[${this.bundle.getCapability()}] Integrity check failed`, { error });

            return false;
        }
    }
}
