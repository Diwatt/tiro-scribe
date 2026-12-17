import type { ReleaseCause } from './ReleaseCause';

/** The single ending of one grant: the cause plus the platform reason behind
 * it (queue empty, timeout, stopped, expired). */
export interface Release {
    cause: ReleaseCause;
    reason: string;
}

/** The shape of the native released listener. */
export type ReleaseListener = (release: Release) => void;

/** The progress of one grant: the localized title (the remaining encounters)
 * and the units bar. */
export interface GrantProgress {
    title: string;
    completedUnits: number;
    totalUnits: number;
}

/** The payload of the native released event. */
export interface ReleasedEventPayload {
    cause: string;
    reason: string;
}

/** The answer of the native posting-notification permission request:
 * whether the user granted it. */
export interface NotificationPermissionResponse {
    granted: boolean;
}

/** The request of one grant: the localized notification title and the total
 * the progress bar is built against. */
export interface ExecutionRequestOptions {
    title: string;
    totalUnits: number;
}

/** Contract of the native BackgroundExecution module, resolved lazily through
 * requireNativeModule: a missing module surfaces as a startup error, never a
 * swallowed rejection. */
export interface NativeBackgroundExecution {
    request(options: ExecutionRequestOptions): Promise<void>;
    updateProgress(progress: GrantProgress): Promise<void>;
    release(): Promise<void>;
    requestNotificationPermission(): Promise<NotificationPermissionResponse>;
    addListener(event: 'released', listener: (payload: ReleasedEventPayload) => void): { remove: () => void };
}

/**
 * ExecutionGrant - one granted execution: updateProgress rides the platform
 * surface (the Android notification bar, the iOS task title and progress),
 * release hands the grant back, onReleased announces the single ending
 * whatever caused it, isReleased answers whether it already ended. The grant
 * never ends twice: the native GrantState deduplicates and the flip is
 * guarded here. The ending the grant really met is kept: a listener that
 * subscribes late receives it, never a stand-in.
 */
export class ExecutionGrant {
    private readonly releasedListeners = new Set<ReleaseListener>();
    private readonly native: NativeBackgroundExecution;
    private readonly removeNativeListener: () => void;
    private ending: Release | null = null;

    public constructor(native: NativeBackgroundExecution) {
        this.native = native;
        const subscription = native.addListener('released', (payload: ReleasedEventPayload) => {
            this.handleReleased(payload.cause, payload.reason);
        });
        this.removeNativeListener = () => subscription.remove();
    }

    public get isReleased(): boolean {
        return this.ending !== null;
    }

    public async updateProgress(progress: GrantProgress): Promise<void> {
        if (this.ending !== null) {
            throw new Error('This execution grant is already released.');
        }

        return this.native.updateProgress(progress);
    }

    public async release(): Promise<void> {
        if (this.ending !== null) {
            return;
        }

        return this.native.release();
    }

    /** Subscribes to the release: a late subscriber receives the ending the
     * grant really met. The returned function unsubscribes synchronously. */
    public onReleased(listener: ReleaseListener): () => void {
        if (this.ending !== null) {
            listener(this.ending);
        }
        this.releasedListeners.add(listener);

        return () => {
            this.releasedListeners.delete(listener);
        };
    }

    /** Drops the native subscription once the grant leaves the facade. */
    public dispose(): void {
        this.removeNativeListener();
    }

    /** The native released event: flips once, notifies the listeners once. */
    public handleReleased(cause: string, reason: string): void {
        if (this.ending !== null) {
            return;
        }
        const ending: Release = { cause: cause as ReleaseCause, reason };
        this.ending = ending;
        for (const listener of [...this.releasedListeners]) {
            listener(ending);
        }
    }
}
