import type { NetworkState } from 'expo-network';
import { Container } from '@/Core/Container';
import { ConnectionKind, type NetworkStateReader } from './NetworkStateReader';

type ExpoNetworkModule = typeof import('expo-network');

/** Reads the connection from expo-network and signals its changes. Whatever
 * the API leaves unknown or unreadable reads as cellular: a download then
 * asks for the consent instead of silently bypassing the policy. */
export class ExpoNetworkStateReader implements NetworkStateReader {
    public async read(): Promise<ConnectionKind> {
        try {
            const Network = await this.nativeModule();

            return ExpoNetworkStateReader.getKindOf(await Network.getNetworkStateAsync(), Network);
        } catch {
            return ConnectionKind.Cellular;
        }
    }

    public onChange(listener: (connection: ConnectionKind) => void): () => void {
        let disposed = false;
        let nativeUnsubscribe: (() => void) | null = null;
        void this.nativeModule()
            .then((Network) => {
                if (disposed) {
                    return;
                }
                const subscription = Network.addNetworkStateListener((state) => {
                    if (disposed) {
                        return;
                    }
                    listener(ExpoNetworkStateReader.getKindOf(state, Network));
                });
                nativeUnsubscribe = (): void => subscription.remove();
            })
            .catch(() => {
                nativeUnsubscribe = (): void => {};
            });

        return (): void => {
            disposed = true;
            nativeUnsubscribe?.();
        };
    }

    /** SAFETY: the one dynamic import of the codebase's downloader chain -
     * expo-network is a native ESM-only module that jest cannot require at
     * module load; resolving it here keeps every suite importing the
     * downloader free of the native module (Metro resolves it at build time). */
    private async nativeModule(): Promise<ExpoNetworkModule> {
        return import('expo-network');
    }

    private static getKindOf(state: NetworkState, network: ExpoNetworkModule): ConnectionKind {
        if (state.isConnected === false || state.isInternetReachable === false) {
            return ConnectionKind.Offline;
        }
        if (state.type === network.NetworkStateType.WIFI || state.type === network.NetworkStateType.ETHERNET) {
            return ConnectionKind.Unmetered;
        }

        return ConnectionKind.Cellular;
    }
}

Container.register(ExpoNetworkStateReader, () => new ExpoNetworkStateReader());
