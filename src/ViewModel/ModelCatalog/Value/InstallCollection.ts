import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import type { Installer } from '@/InferenceModel/Installation/Installer';

/** What moves a model onto disk: the installer that plans the downloads, the
 * downloader that fetches them and the network policy that allows them. */
export class InstallCollection {
    public constructor(
        public readonly installer: Installer,
        public readonly downloader: Downloader,
        public readonly authorizer: DownloadNetworkAuthorizer,
    ) {}
}
