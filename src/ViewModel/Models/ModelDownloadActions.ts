import type { Observable } from '@legendapp/state';
import type { ModelDownloadProgress } from '@/InferenceModel/Installation/ModelDownloadProgress';

/** ModelDownloadActions - the model download actions the models screen drives: the
 * live downloads, their size reading and the download actions with the Wi-Fi
 * consent they can require. */
export interface ModelDownloadActions {
    readonly downloadSizeMB$: Observable<number>;
    readonly downloadProgress$: Observable<ModelDownloadProgress>;
    beginModelDownload(): Promise<void>;
    openWifiSettings(): Promise<void>;
    proceedWithCellularDownload(): Promise<void>;
}
