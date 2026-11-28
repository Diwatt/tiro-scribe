import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { DownloadNetworkPolicy } from '@/InferenceModel/Installation/DownloadNetworkPolicy';
import { ConnectionKind, type NetworkStateReader } from '@/InferenceModel/Installation/NetworkStateReader';

interface ReaderStub {
    read: () => Promise<ConnectionKind>;
    onChange: (listener: (connection: ConnectionKind) => void) => () => void;
    emit: (connection: ConnectionKind) => void;
    nbListeners: () => number;
}

const makeReader = (initial: ConnectionKind): ReaderStub => {
    const listeners: Array<(connection: ConnectionKind) => void> = [];

    return {
        read: jest.fn(async (): Promise<ConnectionKind> => initial),
        onChange: (listener): (() => void) => {
            listeners.push(listener);

            return (): void => {
                listeners.splice(listeners.indexOf(listener), 1);
            };
        },
        emit: (connection): void => {
            for (const listener of [...listeners]) {
                listener(connection);
            }
        },
        nbListeners: (): number => listeners.length,
    };
};

const makePolicy = (reader: ReaderStub): DownloadNetworkPolicy => new DownloadNetworkPolicy(reader as unknown as NetworkStateReader);

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('DownloadNetworkPolicy', () => {
    it('allows a download on an unmetered connection', async () => {
        await expect(makePolicy(makeReader(ConnectionKind.Unmetered)).assertDownloadAllowed()).resolves.toBeUndefined();
    });

    it('refuses a cellular download with WifiRequired until the explicit consent', async () => {
        const refusal = makePolicy(makeReader(ConnectionKind.Cellular)).assertDownloadAllowed();

        await expect(refusal).rejects.toBeInstanceOf(ModelDownloadBlockedException);
        await expect(refusal).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.WifiRequired });
    });

    it('allows a cellular download once the consent is granted', async () => {
        const policy = makePolicy(makeReader(ConnectionKind.Cellular));
        policy.approveCellular();

        await expect(policy.assertDownloadAllowed()).resolves.toBeUndefined();
    });

    it('never allows an offline download, consent or not', async () => {
        const policy = makePolicy(makeReader(ConnectionKind.Offline));
        policy.approveCellular();

        const refusal = policy.assertDownloadAllowed();

        await expect(refusal).rejects.toBeInstanceOf(ModelDownloadBlockedException);
        await expect(refusal).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.Offline });
    });
});

describe('onDownloadAllowed', () => {
    it('fires at once when the policy already allows downloads', async () => {
        const reader = makeReader(ConnectionKind.Unmetered);
        const listener = jest.fn();

        makePolicy(reader).onDownloadAllowed(listener);
        await tick();

        expect(listener).toHaveBeenCalledTimes(1);
        expect(reader.nbListeners()).toBe(0);
    });

    it('fires when the connection turns unmetered', async () => {
        const reader = makeReader(ConnectionKind.Cellular);
        const listener = jest.fn();
        makePolicy(reader).onDownloadAllowed(listener);
        await tick();
        expect(listener).not.toHaveBeenCalled();

        reader.emit(ConnectionKind.Unmetered);

        expect(listener).toHaveBeenCalledTimes(1);
        expect(reader.nbListeners()).toBe(0);
    });

    it('keeps waiting while the connection stays refused', async () => {
        const reader = makeReader(ConnectionKind.Cellular);
        const listener = jest.fn();
        makePolicy(reader).onDownloadAllowed(listener);
        await tick();

        reader.emit(ConnectionKind.Cellular);

        expect(listener).not.toHaveBeenCalled();
        expect(reader.nbListeners()).toBe(1);
    });

    it('fires only once even when further allowed readings follow', async () => {
        const reader = makeReader(ConnectionKind.Cellular);
        const listener = jest.fn();
        makePolicy(reader).onDownloadAllowed(listener);
        await tick();

        reader.emit(ConnectionKind.Unmetered);
        reader.emit(ConnectionKind.Unmetered);

        expect(listener).toHaveBeenCalledTimes(1);
    });
});
