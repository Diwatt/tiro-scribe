/**
 * Base API client: holds the generated Client, provides caching.
 */

import type { Client } from '../generated/client/Index';

export abstract class AbstractClient {
    private static readonly requestsByCacheKey = new Map<string, Promise<unknown>>();

    public constructor(protected readonly client: Client) {}

    protected async fetchSharedData<T>(fetcher: () => Promise<{ data: T }>, cacheKey?: string): Promise<T> {
        if (cacheKey == null) {
            const response = await fetcher();

            return response.data;
        }

        const existingPromise = AbstractClient.requestsByCacheKey.get(cacheKey) as Promise<T> | undefined;
        if (existingPromise != null) {
            return existingPromise;
        }

        const promise = fetcher().then((res) => res.data);
        AbstractClient.requestsByCacheKey.set(cacheKey, promise);
        promise.catch(() => {
            if (AbstractClient.requestsByCacheKey.get(cacheKey) === promise) {
                AbstractClient.requestsByCacheKey.delete(cacheKey);
            }
        });

        return promise;
    }
}
