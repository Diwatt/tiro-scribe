import { Container } from '@/Core/Container';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { ExpoNetworkStateReader } from './ExpoNetworkStateReader';
import { ConnectionKind, type NetworkStateReader } from './NetworkStateReader';

/**
 * DownloadNetworkAuthorizer - the one decision every model download passes: an
 * unmetered connection downloads at once, cellular waits for the explicit
 * in-session consent and offline never downloads. It refuses before the
 * download queue is touched, so a refused download leaves no pending entry
 * behind - onboarding, boot, home and reinstalls all share this single
 * policy, and onDownloadAllowed signals when wifi is back so a waiting
 * download starts again without polling.
 */
export class DownloadNetworkAuthorizer {
    private isCellularApproved = false;

    public constructor(private readonly reader: NetworkStateReader) {}

    /** The explicit "download on cellular" consent, granted from the home's
     * wifi modal; it holds for the session and never covers an offline device. */
    public approveCellular(): void {
        this.isCellularApproved = true;
    }

    /** Throws ModelDownloadBlockedException carrying the structured refusal
     * when a model download may not start now. */
    public async assertDownloadAllowed(): Promise<void> {
        const connection = await this.reader.read();
        if (this.isDownloadAllowed(connection)) {
            return;
        }

        throw new ModelDownloadBlockedException(this.getRefusalOf(connection));
    }

    /** Throws the Offline refusal when the device has no usable connection: the
     * catalogue fetch cannot reach the backend, so the caller answers with a
     * structured refusal instead of a bare network error. */
    public async assertOnline(): Promise<void> {
        const connection = await this.reader.read();
        if (connection === ConnectionKind.Offline) {
            throw new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline);
        }
    }

    /** Signals every connection change, allowed or not, so the caller can show
     * the paused state and wait for the policy to allow downloads again. */
    public onConnectionChange(listener: (connection: ConnectionKind) => void): () => void {
        return this.reader.onChange(listener);
    }

    /** Fires when the policy starts allowing downloads again - at once when it
     * already does, otherwise the moment the connection turns allowed. The
     * returned function unsubscribes. */
    public onDownloadAllowed(listener: () => void): () => void {
        let fired = false;
        const fire = (): void => {
            if (fired) {
                return;
            }
            fired = true;
            unsubscribe();
            listener();
        };
        const unsubscribe = this.reader.onChange((connection) => {
            if (this.isDownloadAllowed(connection)) {
                fire();
            }
        });
        void this.reader.read().then((connection) => {
            if (this.isDownloadAllowed(connection)) {
                fire();
            }
        });

        return unsubscribe;
    }

    private isDownloadAllowed(connection: ConnectionKind): boolean {
        return (
            connection === ConnectionKind.Unmetered ||
            ((connection === ConnectionKind.Cellular || connection === ConnectionKind.Unknown) && this.isCellularApproved)
        );
    }

    private getRefusalOf(connection: ConnectionKind): DownloadNetworkRefusal {
        if (connection === ConnectionKind.Cellular) {
            return DownloadNetworkRefusal.WifiRequired;
        }
        if (connection === ConnectionKind.Unknown) {
            return DownloadNetworkRefusal.UnknownConnection;
        }

        return DownloadNetworkRefusal.Offline;
    }
}

Container.register(DownloadNetworkAuthorizer, () => new DownloadNetworkAuthorizer(Container.get(ExpoNetworkStateReader)));
