import { observable } from '@legendapp/state';
import type { AppLogger } from '@/Core/AppLogger';
import type { AsrEngineSetting } from '@/InferenceModel/Asr';
import { AsrEngineKind } from '@/InferenceModel/Asr';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import type { Localization } from '@/Localization';
import type { ModelCache, PipelineLifecycle } from '@/Pipeline';
import { AsrEngineSwitchState } from '@/DevConsole/State/AsrEngineSwitchState';

interface DownloadFixture {
    readonly download: ModelDownload;
    readonly state$: ReturnType<typeof observable<DownloadState>>;
    readonly progress$: ReturnType<typeof observable<number>>;
}

const makeDownload = (
    initialState: DownloadState,
    initialProgress = 0,
    error: string | undefined = undefined,
): DownloadFixture => {
    const state$ = observable(initialState);
    const progress$ = observable(initialProgress);
    const download = {
        state$,
        progress$,
        getState: (): DownloadState => state$.get(),
        getError: (): string | undefined => error,
    } as unknown as ModelDownload;

    return { download, state$, progress$ };
};

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

describe(AsrEngineSwitchState, () => {
    let setting: { select: jest.Mock; getKind: jest.Mock };
    let downloader: { download: jest.Mock };
    let modelCache: { unloadCapabilities: jest.Mock };
    let lifecycle: { requestProcessing: jest.Mock };
    let logger: AppLogger;

    const makeState = (): AsrEngineSwitchState =>
        new AsrEngineSwitchState(
            setting as unknown as AsrEngineSetting,
            downloader as unknown as Downloader,
            modelCache as unknown as ModelCache,
            lifecycle as unknown as PipelineLifecycle,
            { getLocale: (): string => 'fr' } as unknown as Localization,
            logger,
        );

    beforeEach(() => {
        setting = { select: jest.fn(async () => undefined), getKind: jest.fn(() => AsrEngineKind.Whisper) };
        downloader = { download: jest.fn() };
        modelCache = { unloadCapabilities: jest.fn(async () => undefined) };
        lifecycle = { requestProcessing: jest.fn() };
        logger = makeLogger();
    });

    it('switches the engine, unloads the ASR capability, downloads its variant and wakes the pipeline', async () => {
        const fixture = makeDownload(DownloadState.Completed, 100);
        downloader.download.mockResolvedValue(fixture.download);
        const state = makeState();

        await state.select(AsrEngineKind.ParakeetUltra);

        expect(setting.select).toHaveBeenCalledWith(AsrEngineKind.ParakeetUltra);
        expect(modelCache.unloadCapabilities).toHaveBeenCalledWith(['asr']);
        expect(downloader.download).toHaveBeenCalledWith('asr', 'fr');
        expect(lifecycle.requestProcessing).toHaveBeenCalled();
        expect(state.isDownloading$.get()).toBe(false);
        expect(state.downloadSummary$.get()).toBe('asr-parakeet-ultra-int8 installed');
        expect(state.error$.get()).toBeNull();
    });

    it('tracks the progress of an in-flight download until it completes', async () => {
        const fixture = makeDownload(DownloadState.Downloading, 0);
        downloader.download.mockResolvedValue(fixture.download);
        const state = makeState();

        await state.select(AsrEngineKind.ParakeetUltra);

        expect(state.isDownloading$.get()).toBe(true);
        expect(state.downloadSummary$.get()).toBe('asr-parakeet-ultra-int8 · 0%');
        fixture.progress$.set(42);
        expect(state.downloadSummary$.get()).toBe('asr-parakeet-ultra-int8 · 42%');
        fixture.state$.set(DownloadState.Completed);

        expect(state.isDownloading$.get()).toBe(false);
        expect(state.downloadSummary$.get()).toBe('asr-parakeet-ultra-int8 installed');
        expect(state.error$.get()).toBeNull();
    });

    it('surfaces the error of a failed download', async () => {
        const fixture = makeDownload(DownloadState.Failed, 12, 'disk full');
        downloader.download.mockResolvedValue(fixture.download);
        const state = makeState();

        await state.select(AsrEngineKind.ParakeetUltra);

        expect(state.isDownloading$.get()).toBe(false);
        expect(state.error$.get()).toBe('disk full');
    });

    it('surfaces a cancelled download without an explicit error', async () => {
        const state$ = observable(DownloadState.Downloading);
        const download = {
            state$,
            progress$: observable(0),
            getState: (): DownloadState => state$.get(),
            getError: (): string | undefined => undefined,
        } as unknown as ModelDownload;
        downloader.download.mockResolvedValue(download);
        const state = makeState();

        await state.select(AsrEngineKind.ParakeetUltra);
        state$.set(DownloadState.Cancelled);

        expect(state.isDownloading$.get()).toBe(false);
        expect(state.error$.get()).toBe('asr-parakeet-ultra-int8 download cancelled');
    });

    it('logs and surfaces a failure while switching', async () => {
        downloader.download.mockRejectedValue(new Error('catalogue offline'));
        const state = makeState();

        await state.select(AsrEngineKind.ParakeetUltra);

        expect(state.isDownloading$.get()).toBe(false);
        expect(state.error$.get()).toBe('catalogue offline');
        expect(logger.warn).toHaveBeenCalledWith(
            '[AsrEngineSwitchState] engine switch failed',
            expect.objectContaining({ message: 'catalogue offline' }),
        );
    });
});
