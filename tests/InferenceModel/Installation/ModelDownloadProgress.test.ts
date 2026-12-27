import { observable } from '@legendapp/state';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { ModelDownloadProgress } from '@/InferenceModel/Installation/ModelDownloadProgress';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';

const makeDownload = (
    capability: string,
    state: DownloadState,
    progress = 0,
    fileName?: string,
    fileProgress = 0,
): { download: ModelDownload; state$: ReturnType<typeof observable<DownloadState>>; progress$: ReturnType<typeof observable<number>> } => {
    const state$ = observable(state);
    const progress$ = observable(progress);
    const download = {
        capability,
        state$,
        progress$,
        currentFileName$: observable(fileName),
        currentFileProgress$: observable(fileProgress),
        getState: (): DownloadState => state$.get(),
    } as unknown as ModelDownload;

    return { download, state$, progress$ };
};

describe('ModelDownloadProgress', () => {
    it('starts empty and not downloading', () => {
        const progress = new ModelDownloadProgress();

        expect(progress.getDownloads()).toEqual([]);
        expect(progress.isDownloading$.get()).toBe(false);
        expect(progress.currentCapability$.get()).toBeUndefined();
        expect(progress.currentFileName$.get()).toBeUndefined();
        expect(progress.currentFileProgress$.get()).toBe(0);
        expect(progress.currentCapabilityProgress$.get()).toBe(0);
    });

    it('exposes the complete download list in order as a copy', () => {
        const first = makeDownload('vad', DownloadState.Pending);
        const second = makeDownload('asr', DownloadState.Pending);
        const progress = new ModelDownloadProgress();

        progress.setDownloads([first.download, second.download]);

        const downloads = progress.getDownloads();
        expect(downloads).toEqual([first.download, second.download]);
        (downloads as ModelDownload[]).pop();
        expect(progress.getDownloads()).toHaveLength(2);
    });

    it('follows the first downloading capability, its file and its progress', () => {
        const completed = makeDownload('vad', DownloadState.Completed, 100);
        const downloading = makeDownload('asr', DownloadState.Downloading, 42, 'encoder.pte', 55);
        const progress = new ModelDownloadProgress();

        progress.setDownloads([completed.download, downloading.download]);

        expect(progress.isDownloading$.get()).toBe(true);
        expect(progress.currentCapability$.get()).toBe('asr');
        expect(progress.currentFileName$.get()).toBe('encoder.pte');
        expect(progress.currentFileProgress$.get()).toBe(55);
        expect(progress.currentCapabilityProgress$.get()).toBe(42);
    });

    it('updates when the active download progress changes', () => {
        const active = makeDownload('asr', DownloadState.Downloading, 10, 'encoder.pte', 20);
        const progress = new ModelDownloadProgress();
        progress.setDownloads([active.download]);

        active.progress$.set(80);
        expect(progress.currentCapabilityProgress$.get()).toBe(80);
    });

    it('clears the current download when the last one completes', () => {
        const active = makeDownload('asr', DownloadState.Downloading, 10, 'encoder.pte', 20);
        const progress = new ModelDownloadProgress();
        progress.setDownloads([active.download]);

        active.state$.set(DownloadState.Completed);

        expect(progress.isDownloading$.get()).toBe(false);
        expect(progress.currentCapability$.get()).toBeUndefined();
        expect(progress.currentFileName$.get()).toBeUndefined();
        expect(progress.currentFileProgress$.get()).toBe(0);
        expect(progress.currentCapabilityProgress$.get()).toBe(0);
    });

    it('reports not downloading when every download is pending', () => {
        const progress = new ModelDownloadProgress();
        progress.setDownloads([makeDownload('vad', DownloadState.Pending).download]);

        expect(progress.isDownloading$.get()).toBe(false);
    });

    it('resets the computed fields when the list becomes empty', () => {
        const active = makeDownload('asr', DownloadState.Downloading, 10, 'encoder.pte', 20);
        const progress = new ModelDownloadProgress();
        progress.setDownloads([active.download]);

        progress.setDownloads([]);

        expect(progress.getDownloads()).toEqual([]);
        expect(progress.isDownloading$.get()).toBe(false);
        expect(progress.currentCapability$.get()).toBeUndefined();
    });

    it('stops listening to the previous downloads after dispose', () => {
        const active = makeDownload('asr', DownloadState.Downloading, 10, 'encoder.pte', 20);
        const progress = new ModelDownloadProgress();
        progress.setDownloads([active.download]);

        progress.dispose();
        active.progress$.set(90);
        active.state$.set(DownloadState.Completed);

        expect(progress.currentCapabilityProgress$.get()).toBe(10);
        expect(progress.isDownloading$.get()).toBe(true);
    });
});
