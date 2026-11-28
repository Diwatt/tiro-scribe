import type { AppLogger } from '@/Core/AppLogger';
import { ModelUnavailableException } from '@/Exception';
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
    let downloader: { ensureDownloaded: jest.Mock; isBundleCorrupted: jest.Mock; reinstall: jest.Mock };

    const makeModel = (loadBundle: () => Promise<void>): ProbeModel =>
        new ProbeModel(downloader as unknown as Downloader, {} as unknown as ExecuTorchRuntime, makeLogger(), loadBundle);

    beforeEach(() => {
        downloader = {
            ensureDownloaded: jest.fn(async () => {}),
            isBundleCorrupted: jest.fn(async () => false),
            reinstall: jest.fn(async () => {}),
        };
    });

    it('a load failure on corrupted artifacts reinstalls them and surfaces as unavailable', async () => {
        const hydrateError = new Error('AccessFailed: the program file is invalid');
        downloader.isBundleCorrupted.mockResolvedValue(true);
        const model = makeModel(async () => {
            throw hydrateError;
        });

        const failure = model.initialize();
        await expect(failure).rejects.toBeInstanceOf(ModelUnavailableException);
        await expect(failure).rejects.toMatchObject({ capability: CAPABILITY });
        expect(downloader.isBundleCorrupted).toHaveBeenCalledWith(CAPABILITY);
        expect(downloader.reinstall).toHaveBeenCalledWith(CAPABILITY);
        expect(downloader.ensureDownloaded).toHaveBeenCalledWith(CAPABILITY);
    });

    it('a load failure on intact artifacts stays a real error', async () => {
        const hydrateError = new Error('runtime crashed during hydration');
        const model = makeModel(async () => {
            throw hydrateError;
        });

        await expect(model.initialize()).rejects.toBe(hydrateError);
        expect(downloader.isBundleCorrupted).toHaveBeenCalledWith(CAPABILITY);
        expect(downloader.reinstall).not.toHaveBeenCalled();
    });

    it('a healthy load never runs a checksum', async () => {
        const model = makeModel(async () => {});

        await expect(model.initialize()).resolves.toBeUndefined();
        expect(downloader.isBundleCorrupted).not.toHaveBeenCalled();
        expect(downloader.reinstall).not.toHaveBeenCalled();
    });
});
