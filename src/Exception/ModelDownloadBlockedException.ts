import { InferenceModelDownloaderException } from './InferenceModelDownloaderException';

/** Why the download network gate refused to start a model download. */
export enum DownloadNetworkRefusal {
    /** Connected on a metered network without the explicit user consent. */
    WifiRequired = 'wifi_required',
    /** No usable internet connection at all. */
    Offline = 'offline',
}

export class ModelDownloadBlockedException extends InferenceModelDownloaderException {
    public constructor(public readonly refusal: DownloadNetworkRefusal) {
        super(`Model download blocked by the download network policy: ${refusal}`);
        this.name = 'ModelDownloadBlockedException';
    }
}
