import { AbstractClient } from '@/Api/Client/AbstractClient';
import type { Client } from '@/Api/generated/client/Index';

class ExposedClient extends AbstractClient {
    public fetchValue<T>(fetcher: () => Promise<{ data: T }>, cacheKey?: string): Promise<T> {
        return this.fetchSharedData(fetcher, cacheKey);
    }
}

const makeClient = (): ExposedClient => new ExposedClient({} as Client);

describe(AbstractClient, () => {
    it('shares one request between concurrent calls of the same key', async () => {
        const fetcher = jest.fn(async (): Promise<{ data: string }> => ({ data: 'catalogue' }));
        const client = makeClient();

        const [first, second] = await Promise.all([
            client.fetchValue(fetcher, 'shared-key'),
            client.fetchValue(fetcher, 'shared-key'),
        ]);

        expect(first).toBe('catalogue');
        expect(second).toBe('catalogue');
        expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it('forgets a failed request so the next call asks again', async () => {
        const fetcher = jest
            .fn(async (): Promise<{ data: string }> => ({ data: 'catalogue' }))
            .mockRejectedValueOnce(new Error('timed out'));
        const client = makeClient();

        await expect(client.fetchValue(fetcher, 'retry-key')).rejects.toThrow('timed out');
        await expect(client.fetchValue(fetcher, 'retry-key')).resolves.toBe('catalogue');
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it('fetches every call when no cache key is given', async () => {
        const fetcher = jest.fn(async (): Promise<{ data: string }> => ({ data: 'value' }));
        const client = makeClient();

        await client.fetchValue(fetcher);
        await client.fetchValue(fetcher);

        expect(fetcher).toHaveBeenCalledTimes(2);
    });
});
