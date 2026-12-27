/**
 * ModelDownloadProgress - the live download progress the Home screen displays:
 * it subscribes to the active ModelDownloads and derives one observable per
 * field (whether anything downloads, the capability and file in flight, their
 * progress).
 */

import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { DownloadState } from './Value/DownloadState';
import type { ModelDownload } from './ModelDownload';

export class ModelDownloadProgress {
    public readonly isDownloading$: Observable<boolean>;
    public readonly currentCapability$: Observable<string | undefined>;
    public readonly currentFileName$: Observable<string | undefined>;
    public readonly currentFileProgress$: Observable<number>;
    public readonly currentCapabilityProgress$: Observable<number>;
    private readonly downloads: ModelDownload[] = [];
    private disposeFns: (() => void)[] = [];

    public constructor() {
        this.isDownloading$ = observable(false);
        this.currentCapability$ = observable(undefined);
        this.currentFileName$ = observable(undefined);
        this.currentFileProgress$ = observable(0);
        this.currentCapabilityProgress$ = observable(0);
    }

    /** Read-only view of every download this progress tracks. */
    public getDownloads(): readonly ModelDownload[] {
        return [...this.downloads];
    }

    /**
     * Set the active downloads and subscribe to their state changes.
     */
    public setDownloads(downloads: ModelDownload[]): void {
        this.dispose();
        this.downloads.length = 0;
        this.downloads.push(...downloads);

        for (const download of downloads) {
            const disposeState = download.state$.onChange(() => this.updateComputed());
            const disposeProgress = download.progress$.onChange(() => this.updateComputed());
            this.disposeFns.push(disposeState, disposeProgress);
        }

        this.updateComputed();
    }

    /**
     * Clean up subscriptions.
     */
    public dispose(): void {
        for (const dispose of this.disposeFns) {
            dispose();
        }
        this.disposeFns = [];
    }

    private updateComputed(): void {
        if (this.downloads.length === 0) {
            this.isDownloading$.set(false);
            this.currentCapability$.set(undefined);
            this.currentFileName$.set(undefined);
            this.currentFileProgress$.set(0);
            this.currentCapabilityProgress$.set(0);
            return;
        }

        let isDownloading = false;
        let activeDownload: ModelDownload | undefined;

        for (const download of this.downloads) {
            if (download.getState() === DownloadState.Downloading) {
                isDownloading = true;
                if (activeDownload === undefined) {
                    activeDownload = download;
                }
            }
        }

        this.isDownloading$.set(isDownloading);
        this.currentCapability$.set(activeDownload?.capability);
        this.currentFileName$.set(activeDownload?.currentFileName$.get());
        this.currentFileProgress$.set(activeDownload?.currentFileProgress$.get() ?? 0);
        this.currentCapabilityProgress$.set(activeDownload?.progress$.get() ?? 0);
    }
}
