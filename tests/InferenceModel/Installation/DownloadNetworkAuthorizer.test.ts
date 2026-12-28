import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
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

const makeAuthorizer = (reader: ReaderStub): DownloadNetworkAuthorizer => new DownloadNetworkAuthorizer(reader as unknown as NetworkStateReader);

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('DownloadNetworkAuthorizer', () => {
    it('allows a download on an unmetered connection', async () => {
        await expect(makeAuthorizer(makeReader(ConnectionKind.Unmetered)).assertDownloadAllowed()).resolves.toBeUndefined();
    });

    it('refuses a cellular download with WifiRequired until the explicit consent', async () => {
        const refusal = makeAuthorizer(makeReader(ConnectionKind.Cellular)).assertDownloadAllowed();

        await expect(refusal).rejects.toBeInstanceOf(ModelDownloadBlockedException);
        await expect(refusal).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.WifiRequired });
    });

    it('allows a cellular download once the consent is granted', async () => {
        const policy = makeAuthorizer(makeReader(ConnectionKind.Cellular));
        policy.approveCellular();

        await expect(policy.assertDownloadAllowed()).resolves.toBeUndefined();
    });

    it('refuses an unreadable connection with the unknown refusal instead of demanding wifi', async () => {
        const refusal = makeAuthorizer(makeReader(ConnectionKind.Unknown)).assertDownloadAllowed();

        await expect(refusal).rejects.toBeInstanceOf(ModelDownloadBlockedException);
        await expect(refusal).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.UnknownConnection });
    });

    it('allows an unreadable connection once the consent is granted', async () => {
        const policy = makeAuthorizer(makeReader(ConnectionKind.Unknown));
        policy.approveCellular();

        await expect(policy.assertDownloadAllowed()).resolves.toBeUndefined();
    });

    it('never allows an offline download, consent or not', async () => {
        const policy = makeAuthorizer(makeReader(ConnectionKind.Offline));
        policy.approveCellular();

        const refusal = policy.assertDownloadAllowed();

        await expect(refusal).rejects.toBeInstanceOf(ModelDownloadBlockedException);
        await expect(refusal).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.Offline });
    });
});

describe('assertOnline', () => {
    it('accepts a metered connection: the catalogue fetch only needs a link', async () => {
        await expect(makeAuthorizer(makeReader(ConnectionKind.Cellular)).assertOnline()).resolves.toBeUndefined();
    });

    it('accepts an unmetered connection', async () => {
        await expect(makeAuthorizer(makeReader(ConnectionKind.Unmetered)).assertOnline()).resolves.toBeUndefined();
    });

    it('accepts an unreadable connection: the catalogue fetch only needs a link', async () => {
        await expect(makeAuthorizer(makeReader(ConnectionKind.Unknown)).assertOnline()).resolves.toBeUndefined();
    });

    it('refuses with the Offline refusal when the device has no connection', async () => {
        const refusal = makeAuthorizer(makeReader(ConnectionKind.Offline)).assertOnline();

        await expect(refusal).rejects.toBeInstanceOf(ModelDownloadBlockedException);
        await expect(refusal).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.Offline });
    });
});

describe('onConnectionChange', () => {
    it('forwards every connection change and unsubscribes on demand', () => {
        const reader = makeReader(ConnectionKind.Unmetered);
        const listener = jest.fn();
        const unsubscribe = makeAuthorizer(reader).onConnectionChange(listener);

        reader.emit(ConnectionKind.Offline);
        reader.emit(ConnectionKind.Cellular);
        unsubscribe();
        reader.emit(ConnectionKind.Unmetered);

        expect(listener).toHaveBeenNthCalledWith(1, ConnectionKind.Offline);
        expect(listener).toHaveBeenNthCalledWith(2, ConnectionKind.Cellular);
        expect(listener).toHaveBeenCalledTimes(2);
        expect(reader.nbListeners()).toBe(0);
    });
});

describe('onDownloadAllowed', () => {
    it('fires at once when the policy already allows downloads', async () => {
        const reader = makeReader(ConnectionKind.Unmetered);
        const listener = jest.fn();

        makeAuthorizer(reader).onDownloadAllowed(listener);
        await tick();

        expect(listener).toHaveBeenCalledTimes(1);
        expect(reader.nbListeners()).toBe(0);
    });

    it('fires when the connection turns unmetered', async () => {
        const reader = makeReader(ConnectionKind.Cellular);
        const listener = jest.fn();
        makeAuthorizer(reader).onDownloadAllowed(listener);
        await tick();
        expect(listener).not.toHaveBeenCalled();

        reader.emit(ConnectionKind.Unmetered);

        expect(listener).toHaveBeenCalledTimes(1);
        expect(reader.nbListeners()).toBe(0);
    });

    it('keeps waiting while the connection stays refused', async () => {
        const reader = makeReader(ConnectionKind.Cellular);
        const listener = jest.fn();
        makeAuthorizer(reader).onDownloadAllowed(listener);
        await tick();

        reader.emit(ConnectionKind.Cellular);

        expect(listener).not.toHaveBeenCalled();
        expect(reader.nbListeners()).toBe(1);
    });

    it('fires only once even when further allowed readings follow', async () => {
        const reader = makeReader(ConnectionKind.Cellular);
        const listener = jest.fn();
        makeAuthorizer(reader).onDownloadAllowed(listener);
        await tick();

        reader.emit(ConnectionKind.Unmetered);
        reader.emit(ConnectionKind.Unmetered);

        expect(listener).toHaveBeenCalledTimes(1);
    });
});
