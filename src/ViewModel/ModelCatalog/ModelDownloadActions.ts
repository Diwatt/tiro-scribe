import type { Observable } from '@legendapp/state';
import type { ModelDownloadTracker } from '@/InferenceModel/Installation/ModelDownloadTracker';

/** ModelDownloadActions - the model download actions the models screen drives: the
 * live downloads, their size reading and the download actions with the Wi-Fi
 * consent they can require. */
// ast-grep-ignore: no-plural-type — a narrow view of the download actions, plural by nature
export interface ModelDownloadActions {
    readonly downloadSizeMB$: Observable<number>;
    readonly downloadProgress$: Observable<ModelDownloadTracker>;
    beginModelDownload(): Promise<void>;
    openWifiSettings(): Promise<void>;
    proceedWithCellularDownload(): Promise<void>;
}
