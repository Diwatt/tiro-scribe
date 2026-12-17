import { requireNativeModule } from 'expo-modules-core';
import type { ExecutionRequestOptions, NativeBackgroundExecution } from './ExecutionGrant';
import { ExecutionGrant } from './ExecutionGrant';
import type { ExecutionRequestReason } from './ExecutionRequestException';
import { ExecutionRequestException } from './ExecutionRequestException';

/**
 * BackgroundExecution - the one TypeScript layer facing the native module,
 * on the model of the Wake Lock API: request at the session end, an object
 * granted by the system, release or a system release announced through the
 * grant. One grant at a time: a request while a grant is active returns it.
 * A missing native module surfaces as a startup error, never a swallowed
 * rejection.
 */
export class BackgroundExecution {
    /** Maps the native rejection codes to the typed reason: the request
     * timeout, the keep-alive that failed to enter the foreground, or the
     * rest - the system refusal. */
    private static readonly REASON_BY_CODE: ReadonlyMap<string, ExecutionRequestReason> = new Map([
        ['REQUEST_TIMEOUT', 'timeout'],
        ['SERVICE_FAILED', 'serviceFailed'],
        ['START_FAILED', 'refused'],
        ['REQUEST_IN_FLIGHT', 'refused'],
    ]);

    private native: NativeBackgroundExecution | null = null;
    private activeGrant: ExecutionGrant | null = null;

    /** Requests the granted execution: resolves once the system confirmed it
     * (the Android keep-alive entered the foreground, the iOS launch handler
     * ran). Rejects when the system refuses, the service fails, or the
     * request stays silent past its deadline. */
    public async request(options: ExecutionRequestOptions): Promise<ExecutionGrant> {
        if (this.activeGrant && !this.activeGrant.isReleased) {
            return this.activeGrant;
        }
        this.activeGrant?.dispose();
        this.activeGrant = null;

        const native = this.resolveNative();
        const grant = new ExecutionGrant(native);
        try {
            await native.request(options);
        } catch (error: unknown) {
            grant.dispose();
            // A refusal racing a late system grant would leave the keep-alive
            // running with no grant in JavaScript: hand it back unconditionally.
            void native.release().catch(() => undefined);

            throw this.requestException(error);
        }
        this.activeGrant = grant;

        return grant;
    }

    /** Surfaces a missing native module at startup: the keep-alive calls it
     * in start(), so the app learns of a broken module here instead of at the
     * first session end. */
    public assertAvailable(): void {
        this.resolveNative();
    }

    /** The native module resolution: the first call binds it, and a missing
     * module throws with an actionable message. */
    private resolveNative(): NativeBackgroundExecution {
        if (this.native == null) {
            this.native = requireNativeModule<NativeBackgroundExecution>('BackgroundExecution');
        }

        return this.native;
    }

    /** Maps the native rejection to the typed request exception: the code
     * carries the reason. */
    private requestException(error: unknown): ExecutionRequestException {
        const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
        const message = error instanceof Error ? error.message : String(error);
        const reason = BackgroundExecution.REASON_BY_CODE.get(code) ?? 'refused';

        return new ExecutionRequestException(message, reason);
    }
}
