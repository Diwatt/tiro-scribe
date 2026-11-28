/**
 * AppStartup – Hardware check → auth check → state for routing.
 * Singleton. Run run() on app mount. State is observable via state$.
 */

import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { ModelDownloadFailureMessage } from '@/InferenceModel/Installation/ModelDownloadFailureMessage';
import { Localization } from '@/Localization';
import { PipelineLifecycle, ProcessingKeepAlive } from '@/Pipeline';
import { DeviceCompatibilityGate } from '@/Security/DeviceCompatibilityGate';
import { GlobalActivityStatus } from '@/State/GlobalActivityStatus';
import { DownloadState } from '../InferenceModel/Installation/DownloadState';
import type { ModelDownload } from '../InferenceModel/Installation/ModelDownload';
import { TherapistAccessStatus, TherapistRepository } from '../Repository/TherapistRepository';
import { ActivityStatus } from './GlobalActivityStatus';

export enum StartupState {
    /** Initial state. */
    Booting = 'booting',
    /** Device incompatible. */
    HardwareRejected = 'hardware_rejected',
    /** Device OK, no user/session. */
    Onboarding = 'onboarding',
    /** Device OK, user has session. */
    Ready = 'ready',
    /** Therapist on file but the keychain key is gone: restore by password or recovery code, never onboard a new vault. */
    Restore = 'restore',
    /** The keychain is unreadable (reboot before first unlock, device asleep): wait and retry. */
    VaultInaccessible = 'vault_inaccessible',
}

export class AppStartup {
    /** The success bar never flashes before the startup delay elapsed. */
    private static readonly AUTO_HIDE_DELAY_MS = 3000;
    private static readonly STARTUP_DELAY_MS = 5000;

    private readonly state: Observable<StartupState>;

    public constructor(
        initialState: StartupState,
        private readonly activityStatus: GlobalActivityStatus,
        private readonly deviceGate: DeviceCompatibilityGate,
        private readonly downloader: Downloader,
        private readonly getAccessStatus: () => Promise<TherapistAccessStatus>,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
        private readonly pipelineStart: () => void,
    ) {
        this.state = observable<StartupState>(initialState);
    }

    /** Expo-router path a startup state must land on; null while booting (the gate keeps its launch screen). */
    public static routeFor(state: StartupState): string | null {
        switch (state) {
            case StartupState.Booting:
                return null;
            case StartupState.HardwareRejected:
                return '/incompatible';
            case StartupState.Onboarding:
                return '/onboarding';
            case StartupState.Ready:
                return '/main';
            case StartupState.Restore:
                return '/restore';
            case StartupState.VaultInaccessible:
                return '/vault-inaccessible';
        }
    }

    public async run(): Promise<void> {
        const bootStart = Date.now();

        this.state.set(StartupState.Booting);

        // show an initial pending status during app boot; hide it after 5 seconds
        const compatible = this.deviceGate.isCompatible();
        if (!compatible) {
            this.state.set(StartupState.HardwareRejected);
            return;
        }

        const status = await this.getAccessStatus();
        switch (status) {
            case TherapistAccessStatus.Active:
                this.state.set(StartupState.Ready);
                this.pipelineStart();
                return;
            case TherapistAccessStatus.KeyMissing:
                this.state.set(StartupState.Restore);
                return;
            case TherapistAccessStatus.VaultInaccessible:
                this.state.set(StartupState.VaultInaccessible);
                return;
            case TherapistAccessStatus.NoTherapist:
                break;
        }

        this.state.set(StartupState.Onboarding);
        await this.downloadSpeakerId(bootStart);
    }

    public get stateObservable(): Observable<StartupState> {
        return this.state;
    }

    /** Start Cam++ model download in background so it is ready before voice calibration step. */
    private async downloadSpeakerId(bootStart: number): Promise<void> {
        const ll = this.localization.getLL();
        this.setSpeakerStatus(ActivityStatus.Pending, ll.download.speakerModel());

        let download: ModelDownload;
        try {
            download = await this.downloader.download('speaker_id');
        } catch (err) {
            this.markSpeakerDownloadFailed(err, err instanceof Error ? err.stack : undefined);
            return;
        }

        // update UI as progress events arrive
        download.progress$.onChange(({ value: progress }) => {
            const percentage = Math.round(progress);
            this.setSpeakerStatus(ActivityStatus.Pending, `${ll.download.speakerModel()} ${percentage}%`);
        });

        // watch state changes, plus the state that may already be terminal
        download.state$.onChange(({ value: state }) => {
            this.handleDownloadState(download, state, bootStart);
        });
        this.handleDownloadState(download, download.getState(), bootStart);
    }

    /** Surfaces success or failure of the speaker download; covers the
        already-terminal case before our subscription fired. */
    private handleDownloadState(download: ModelDownload, state: DownloadState, bootStart: number): void {
        if (state === DownloadState.Completed) {
            this.showSpeakerDownloadSuccess(bootStart);
            return;
        }
        if (state === DownloadState.Failed || state === DownloadState.Cancelled) {
            this.markSpeakerDownloadFailed(download.getError());
        }
    }

    private markSpeakerDownloadFailed(error: unknown, errorDetails?: unknown): void {
        this.logger.error('Speaker model download failed', { error, errorDetails });
        this.setSpeakerStatus(ActivityStatus.Error, ModelDownloadFailureMessage.getFor(this.localization, error));
    }

    private setSpeakerStatus(status: ActivityStatus, message: string, autoHideDelayMs?: number): void {
        this.activityStatus.setStatus(status, message, undefined, autoHideDelayMs ?? 0);
    }

    /** Shows the success bar, never before the minimum startup delay elapsed. */
    private showSpeakerDownloadSuccess(bootStart: number): void {
        const ll = this.localization.getLL();
        const elapsedMs = Date.now() - bootStart;
        const remainingDelayMs = Math.max(0, AppStartup.STARTUP_DELAY_MS - elapsedMs);
        const show = (): void => {
            this.setSpeakerStatus(
                ActivityStatus.Success,
                ll.download.speakerModelSuccess(),
                AppStartup.AUTO_HIDE_DELAY_MS,
            );
        };

        if (remainingDelayMs > 0) {
            setTimeout(show, remainingDelayMs);
            return;
        }
        show();
    }
}

Container.register(
    AppStartup,
    () =>
        new AppStartup(
            StartupState.Booting,
            Container.get(GlobalActivityStatus),
            Container.get(DeviceCompatibilityGate),
            Container.get(Downloader),
            // lazy: the ORM instantiates TherapistRepository itself and is not
            // ready while the AppBoot graph resolves (RecoveryState builds
            // before Database.initialize)
            () => Container.get(TherapistRepository).getAccessStatus(),
            Container.get(Localization),
            Container.get(AppLogger),
            // lazy: the pipeline resolves the repositories that only exist
            // after Database.initialize (the unlock reached Active)
            () => {
                Container.get(PipelineLifecycle).start();
                Container.get(ProcessingKeepAlive).start();
            },
        ),
);
