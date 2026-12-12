import { ExpoNetworkStateReader } from '@/InferenceModel/Installation/ExpoNetworkStateReader';
import { ConnectionKind } from '@/InferenceModel/Installation/NetworkStateReader';

type ConnectionState = Record<string, unknown>;

const mockNetwork = {
    getNetworkStateAsync: jest.fn(),
    addNetworkStateListener: jest.fn(),
    NetworkStateType: { WIFI: 'WIFI', ETHERNET: 'ETHERNET', CELLULAR: 'CELLULAR', NONE: 'NONE' },
};

jest.mock('expo-network', () => mockNetwork);

const readOf = async (state: ConnectionState): Promise<ConnectionKind> => {
    mockNetwork.getNetworkStateAsync.mockResolvedValueOnce(state);

    return new ExpoNetworkStateReader().read();
};

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('ExpoNetworkStateReader', () => {
    beforeEach(() => {
        mockNetwork.getNetworkStateAsync.mockReset();
        mockNetwork.addNetworkStateListener.mockReset();
    });

    it('reads wifi as unmetered', async () => {
        await expect(readOf({ isConnected: true, isInternetReachable: true, type: 'WIFI' })).resolves.toBe(
            ConnectionKind.Unmetered,
        );
    });

    it('reads ethernet as unmetered: the emulator and wired devices download freely', async () => {
        await expect(readOf({ isConnected: true, isInternetReachable: true, type: 'ETHERNET' })).resolves.toBe(
            ConnectionKind.Unmetered,
        );
    });

    it('reads cellular as cellular', async () => {
        await expect(readOf({ isConnected: true, isInternetReachable: true, type: 'CELLULAR' })).resolves.toBe(
            ConnectionKind.Cellular,
        );
    });

    it('reads a disconnected device as offline', async () => {
        await expect(readOf({ isConnected: false, type: 'WIFI' })).resolves.toBe(ConnectionKind.Offline);
    });

    it('reads unreachable internet as offline even while connected', async () => {
        await expect(readOf({ isConnected: true, isInternetReachable: false, type: 'CELLULAR' })).resolves.toBe(
            ConnectionKind.Offline,
        );
    });

    it('reads the NONE type as offline: no interface means no route', async () => {
        await expect(
            readOf({ isConnected: true, isInternetReachable: true, type: 'NONE' }),
        ).resolves.toBe(ConnectionKind.Offline);
    });

    it('reads an unknown type as unknown so the consent is asked without claiming wifi', async () => {
        await expect(readOf({ isConnected: true, isInternetReachable: true })).resolves.toBe(ConnectionKind.Unknown);
    });

    it('reads a failing network module as offline so no download is proposed', async () => {
        mockNetwork.getNetworkStateAsync.mockRejectedValueOnce(new Error('native module missing'));

        await expect(new ExpoNetworkStateReader().read()).resolves.toBe(ConnectionKind.Offline);
    });

    it('maps the native change events and unsubscribes on dispose', async () => {
        const captured: { listener: ((state: ConnectionState) => void) | null } = { listener: null };
        const remove = jest.fn();
        mockNetwork.addNetworkStateListener.mockImplementationOnce((listener: (state: ConnectionState) => void) => {
            captured.listener = listener;

            return { remove };
        });

        const listener = jest.fn();
        const unsubscribe = new ExpoNetworkStateReader().onChange(listener);
        await tick();

        captured.listener?.({ isConnected: true, isInternetReachable: true, type: 'WIFI' });
        expect(listener).toHaveBeenCalledWith(ConnectionKind.Unmetered);

        unsubscribe();
        expect(remove).toHaveBeenCalledTimes(1);

        captured.listener?.({ isConnected: true, isInternetReachable: true, type: 'CELLULAR' });
        expect(listener).toHaveBeenCalledTimes(1);
    });
});
