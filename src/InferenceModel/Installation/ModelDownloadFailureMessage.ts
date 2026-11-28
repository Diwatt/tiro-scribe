import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import type { Localization } from '@/Localization';

/**
 * ModelDownloadFailureMessage - the localized status line for a failed model
 * download: the network refusals carry their own words, anything else falls
 * back to the generic failure line.
 */
export class ModelDownloadFailureMessage {
    public static getFor(localization: Localization, error: unknown): string {
        const ll = localization.getLL();
        if (!(error instanceof ModelDownloadBlockedException)) {
            return ll.download.speakerModelError();
        }
        if (error.refusal === DownloadNetworkRefusal.Offline) {
            return ll.download.offline();
        }

        return ll.download.wifiRequired();
    }
}
