/** How the device is connected right now, as the download network gate reads it. */
export enum ConnectionKind {
    /** Wi-Fi or ethernet: not the user's cellular data plan. */
    Unmetered = 'unmetered',
    /** Cellular data: downloads wait for the explicit user consent. */
    Cellular = 'cellular',
    /** Connected with an unreadable interface type: consent-gated like
     * cellular, never silently treated as Wi-Fi. */
    Unknown = 'unknown',
    /** No usable internet connection. */
    Offline = 'offline',
}

/** Reads the connection for the download network policy, and signals every
 * change so a waiting download can start the moment it becomes allowed. */
export interface NetworkStateReader {
    read(): Promise<ConnectionKind>;
    onChange(listener: (connection: ConnectionKind) => void): () => void;
}
