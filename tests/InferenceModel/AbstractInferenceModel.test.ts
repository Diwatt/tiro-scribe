import type { AppLogger } from '@/Core/AppLogger';
import { DownloadNetworkRefusal, ModelDownloadBlockedException, ModelUnavailableException } from '@/Exception';
import { AbstractInferenceModel } from '@/InferenceModel/AbstractInferenceModel';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ExecuTorchRuntime } from '@/InferenceModel/ExecuTorch';

const CAPABILITY = 'probe';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger);

class ProbeModel extends AbstractInferenceModel {
    private nextLoadBundle: () => Promise<void>;

    public constructor(
        downloader: Downloader,
        executorch: ExecuTorchRuntime,
        logger: AppLogger,
        loadBundle: () => Promise<void>,
    ) {
        super(CAPABILITY, downloader, executorch, logger);
        this.nextLoadBundle = loadBundle;
    }

    protected async loadBundle(): Promise<void> {
        await this.nextLoadBundle();
    }

    protected releaseBundle(): void {}
}

describe('AbstractInferenceModel', () => {
    let downloader: { ensureDownloaded: jest.Mock; repairIfCorrupted: jest.Mock };

    const makeModel = (loadBundle: () => Promise<void>): ProbeModel =>
        new ProbeModel(downloader as unknown as Downloader, {} as unknown as ExecuTorchRuntime, makeLogger(), loadBundle);

    beforeEach(() => {
        downloader = {
            ensureDownloaded: jest.fn(async () => {}),
            repairIfCorrupted: jest.fn(async () => false),
        };
    });

    it('a load failure on corrupted artifacts repairs them and surfaces as unavailable', async () => {
        const hydrateError = new Error('AccessFailed: the program file is invalid');
        downloader.repairIfCorrupted.mockResolvedValue(true);
        const model = makeModel(async () => {
            throw hydrateError;
        });

        const failure = model.initialize();
        await expect(failure).rejects.toBeInstanceOf(ModelUnavailableException);
        await expect(failure).rejects.toMatchObject({ capability: CAPABILITY });
        expect(downloader.repairIfCorrupted).toHaveBeenCalledWith(CAPABILITY);
        expect(downloader.ensureDownloaded).toHaveBeenCalledWith(CAPABILITY);
    });

    it('a load failure on intact artifacts stays a real error', async () => {
        const hydrateError = new Error('runtime crashed during hydration');
        const model = makeModel(async () => {
            throw hydrateError;
        });

        await expect(model.initialize()).rejects.toBe(hydrateError);
        expect(downloader.repairIfCorrupted).toHaveBeenCalledWith(CAPABILITY);
    });

    it('a download refused by the network policy surfaces as unavailable so the job waits', async () => {
        const downloadError = new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline);
        downloader.ensureDownloaded.mockRejectedValue(downloadError);
        const model = makeModel(async () => {});

        const failure = model.initialize();

        await expect(failure).rejects.toBeInstanceOf(ModelUnavailableException);
        await expect(failure).rejects.toMatchObject({ capability: CAPABILITY, originalError: downloadError });
    });

    it('an integrity check that cannot resolve never masks the load failure', async () => {
        const hydrateError = new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline);
        downloader.repairIfCorrupted.mockRejectedValue(new Error('offline'));
        const model = makeModel(async () => {
            throw hydrateError;
        });

        const failure = model.initialize();

        await expect(failure).rejects.toBeInstanceOf(ModelUnavailableException);
        await expect(failure).rejects.toMatchObject({ originalError: hydrateError });
    });

    it('a healthy load never runs a checksum', async () => {
        const model = makeModel(async () => {});

        await expect(model.initialize()).resolves.toBeUndefined();
        expect(downloader.repairIfCorrupted).not.toHaveBeenCalled();
    });
});
