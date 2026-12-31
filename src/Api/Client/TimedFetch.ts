import { Container } from '@/Core/Container';

/**
 * TimedFetch - bounds every API request with a deadline: React Native's HTTP
 * client sets no timeout, so a server that never answers would hold the caller
 * forever. The deadline aborts the request, whose rejection lets the pending
 * request cache forget the call and the next attempt start fresh.
 */
export class TimedFetch {
    /** The longest a single API request may stay unanswered. */
    public static readonly DEFAULT_TIMEOUT_MS = 10_000;

    public constructor(private readonly timeoutMs: number = TimedFetch.DEFAULT_TIMEOUT_MS) {}

    /** The fetch implementation carrying the deadline, for client.setConfig. */
    public getFetch(): typeof fetch {
        return (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => this.perform(input, init);
    }

    private perform(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const deadline = AbortSignal.timeout(this.timeoutMs);
        const signal = init?.signal == null ? deadline : AbortSignal.any([init.signal, deadline]);

        return globalThis.fetch(input, { ...init, signal });
    }
}

Container.register(TimedFetch, () => new TimedFetch());
