import { TimedFetch } from '@/Api/Client/TimedFetch';

describe(TimedFetch, () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('passes the request through within the deadline', async () => {
        const response = { ok: true } as Response;
        const fakeFetch = jest.fn(async (): Promise<Response> => response);
        globalThis.fetch = fakeFetch as unknown as typeof fetch;
        const timedFetch = new TimedFetch(50);

        const result = await timedFetch.getFetch()('http://catalogue.test/models');

        expect(result).toBe(response);
        expect(fakeFetch).toHaveBeenCalledTimes(1);
    });

    it('aborts a request that outlives the deadline', async () => {
        let forwardedSignal: AbortSignal | undefined;
        globalThis.fetch = jest.fn((_input: RequestInfo | URL, init?: RequestInit) => {
            forwardedSignal = init?.signal ?? undefined;

            return new Promise<Response>((_resolve, reject) => {
                init?.signal?.addEventListener('abort', () => reject(new Error('request aborted')));
            });
        }) as unknown as typeof fetch;
        const timedFetch = new TimedFetch(10);

        await expect(timedFetch.getFetch()('http://catalogue.test/models')).rejects.toThrow('request aborted');
        expect(forwardedSignal?.aborted).toBe(true);
    });

    it('aborts the request when the caller signal aborts first', async () => {
        const caller = new AbortController();
        globalThis.fetch = jest.fn(
            (_input: RequestInfo | URL, init?: RequestInit) =>
                new Promise<Response>((_resolve, reject) => {
                    init?.signal?.addEventListener('abort', () => reject(new Error('caller aborted')));
                }),
        ) as unknown as typeof fetch;
        const fetchPromise = new TimedFetch(5_000).getFetch()('http://catalogue.test/models', {
            signal: caller.signal,
        });
        caller.abort();

        await expect(fetchPromise).rejects.toThrow('caller aborted');
    });
});
