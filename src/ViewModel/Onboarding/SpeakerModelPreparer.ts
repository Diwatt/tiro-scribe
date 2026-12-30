import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { ModelDownloadFailureMessage } from '@/InferenceModel/Installation/Value/ModelDownloadFailureMessage';
import { Localization } from '@/Localization';
import { ActivityStatus } from '@/Entity';
import { GlobalActivityStatus } from '@/ViewModel/Activity/GlobalActivityStatus';

/**
 * SpeakerModelPreparer - downloads the speaker-id model the voice
 * calibration depends on: absent locally it downloads with progress on the
 * global activity bar, resolves once completed and rejects carrying the
 * download error on failure or cancellation.
 */
export class SpeakerModelPreparer {
    private static readonly CAPABILITY = 'speaker_id';

    private download: ModelDownload | null = null;

    public constructor(
        private readonly downloader: Downloader,
        private readonly globalActivityStatus: GlobalActivityStatus,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
    ) {}

    public async prepare(onProgress: (progress: number) => void): Promise<void> {
        if (await this.downloader.getLocalPath(SpeakerModelPreparer.CAPABILITY)) {
            return;
        }

        const ll = this.localization.getLL();
        this.globalActivityStatus.setStatus(ActivityStatus.Pending, ll.download.speakerModel());
        const download = await this.downloader.download(SpeakerModelPreparer.CAPABILITY);
        this.download = download;
        try {
            // the subscription dies with the abandoned download object: the
            // observable is unreachable once the preparation clears its field
            download.progress$.onChange(({ value: progress }) => {
                const percentage = Math.round(progress);
                this.globalActivityStatus.setStatus(
                    ActivityStatus.Pending,
                    `${ll.download.speakerModel()} ${percentage}%`,
                );
                onProgress(progress);
            });

            await this.waitForTerminalState(download);
            this.globalActivityStatus.setStatus(
                ActivityStatus.Success,
                ll.download.speakerModelSuccess(),
                undefined,
                3000,
            );
        } catch (error: unknown) {
            this.logger.error('Speaker model download failed', { error });
            this.globalActivityStatus.setStatus(
                ActivityStatus.Error,
                ModelDownloadFailureMessage.getFor(this.localization, error),
            );
            throw error;
        } finally {
            this.download = null;
        }
    }

    /** Cancels an in-flight download: the onboarding step is being reset. */
    public cancel(): void {
        this.download?.cancel();
        this.download = null;
    }

    /** The one waiting path: resolves on Completed, rejects carrying the
     * download error on Failed/Cancelled; already-terminal states covered. */
    private async waitForTerminalState(download: ModelDownload): Promise<void> {
        const state = download.getState();
        if (state === DownloadState.Completed) {
            return;
        }
        if (state === DownloadState.Failed || state === DownloadState.Cancelled) {
            throw download.getError();
        }

        await new Promise<void>((resolve, reject) => {
            download.state$.onChange(({ value: state }) => {
                if (state === DownloadState.Completed) {
                    resolve();
                }
                if (state === DownloadState.Failed || state === DownloadState.Cancelled) {
                    reject(download.getError());
                }
            });
        });
    }
}

Container.register(
    SpeakerModelPreparer,
    () =>
        new SpeakerModelPreparer(
            Container.get(Downloader),
            Container.get(GlobalActivityStatus),
            Container.get(Localization),
            Container.get(AppLogger),
        ),
);
