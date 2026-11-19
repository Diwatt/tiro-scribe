/**
 * ExecutorCollection - Manages a collection of download executors with computed state.
 *
 * Provides derived observables for the active download, as displayed on the Home screen.
 */

import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import type { DownloadTaskExecutor } from './DownloadTaskExecutor';
import { DownloadState } from './Type';

export class ExecutorCollection {
    private readonly executors: DownloadTaskExecutor[] = [];
    public readonly isDownloading$: Observable<boolean>;
    public readonly currentCapability$: Observable<string | undefined>;
    public readonly currentFileName$: Observable<string | undefined>;
    public readonly currentFileProgress$: Observable<number>;
    public readonly currentCapabilityProgress$: Observable<number>;
    private disposeFns: (() => void)[] = [];

    public constructor() {
        this.isDownloading$ = observable(false);
        this.currentCapability$ = observable(undefined);
        this.currentFileName$ = observable(undefined);
        this.currentFileProgress$ = observable(0);
        this.currentCapabilityProgress$ = observable(0);
    }

    /**
     * Set executors and subscribe to their state changes.
     */
    public setExecutors(executors: DownloadTaskExecutor[]): void {
        this.dispose();
        this.executors.length = 0;
        this.executors.push(...executors);

        for (const executor of executors) {
            const disposeState = executor.state$.onChange(() => this.updateComputed());
            const disposeProgress = executor.progress$.onChange(() => this.updateComputed());
            this.disposeFns.push(disposeState, disposeProgress);
        }

        this.updateComputed();
    }

    private updateComputed(): void {
        if (this.executors.length === 0) {
            this.isDownloading$.set(false);
            this.currentCapability$.set(undefined);
            this.currentFileName$.set(undefined);
            this.currentFileProgress$.set(0);
            this.currentCapabilityProgress$.set(0);
            return;
        }

        let isDownloading = false;
        let activeExecutor: DownloadTaskExecutor | undefined;

        for (const executor of this.executors) {
            if (executor.getState() === DownloadState.Downloading) {
                isDownloading = true;
                if (activeExecutor === undefined) {
                    activeExecutor = executor;
                }
            }
        }

        this.isDownloading$.set(isDownloading);
        this.currentCapability$.set(activeExecutor?.capability);
        this.currentFileName$.set(activeExecutor?.currentFileName$.get());
        this.currentFileProgress$.set(activeExecutor?.currentFileProgress$.get() ?? 0);
        this.currentCapabilityProgress$.set(activeExecutor?.progress$.get() ?? 0);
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
}
