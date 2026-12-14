import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { ModelDownloadFailureMessage } from '@/InferenceModel/Installation/Value/ModelDownloadFailureMessage';
import { Localization } from '@/Localization';
import { BackgroundLeaseCoordinator, PipelineLifecycle } from '@/Pipeline';
import { TherapistAccessStatus, TherapistRepository } from '@/Repository/TherapistRepository';
import { DeviceCompatibilityVerifier } from '@/Security/DeviceCompatibilityVerifier';
import { ActivityStatus, GlobalActivityStatus } from '@/State/GlobalActivityStatus';
import { OrphanVaultResetState } from './OrphanVaultResetState';
import { VaultFileState, VaultLifecycle } from './VaultLifecycle';

export enum StartupState {
    /** Initial state. */
    Booting = 'booting',
    /** Device incompatible. */
    HardwareRejected = 'hardware_rejected',
    /** Vault files on disk: the user must unlock before anything else. */
    Unlock = 'unlock',
    /** The vault files disagree (orphan): the recovery screen takes over. */
    Recovery = 'recovery',
    /** Device OK, no user/session. */
    Onboarding = 'onboarding',
    /** Device OK, user has session. */
    Ready = 'ready',
    /** Therapist on file but the keychain key is gone: restore by password or recovery code, never onboard a new vault. */
    Restore = 'restore',
    /** The keychain is unreadable (reboot before first unlock, device asleep): wait and retry. */
    VaultInaccessible = 'vault_inaccessible',
}

/**
 * AppStartup – The app startup, end to end: a one-shot cold-boot sequence
 * (dev-requested reset, device gate, vault classification) then the
 * re-evaluable session state that decides where the app lands after each
 * vault opening. State is observable; routeFor maps it to its screen.
 */
export class AppStartup {
    /** The success bar never flashes before the startup delay elapsed. */
    private static readonly AUTO_HIDE_DELAY_MS = 3000;
    private static readonly STARTUP_DELAY_MS = 5000;

    private readonly state: Observable<StartupState>;

    public constructor(
        initialState: StartupState,
        private readonly activityStatus: GlobalActivityStatus,
        private readonly appConfig: AppConfig,
        private readonly deviceGate: DeviceCompatibilityVerifier,
        private readonly downloader: Downloader,
        private readonly getAccessStatus: () => Promise<TherapistAccessStatus>,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
        private readonly pipelineStart: () => void,
        private readonly orphanVaultReset: OrphanVaultResetState,
        private readonly vaultLifecycle: VaultLifecycle,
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
            case StartupState.Unlock:
                return '/unlock';
            case StartupState.Recovery:
                return '/recovery';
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

    /** One-shot cold boot: dev-requested reset, device gate, then the vault
        files' classification decides between unlock, recovery and first-install
        creation. */
    public async start(): Promise<void> {
        await AppStartup.resetDatabaseIfDevRequested(this.appConfig);

        if (!this.deviceGate.isCompatible()) {
            this.state.set(StartupState.HardwareRejected);
            return;
        }

        try {
            const fileState = await this.vaultLifecycle.getFileState();
            switch (fileState) {
                case VaultFileState.SetupInterrupted:
                    // The keyfile is written before any vault data, so a
                    // database without it is empty by construction: wiping it
                    // is lossless, and a reload before the finalize restarts
                    // onboarding instead of stranding the user on a reset screen.
                    this.logger.warn('[Gate] wiping an interrupted empty vault');
                    await this.vaultLifecycle.resetVaultFiles();
                    await this.vaultLifecycle.createVault();
                    await this.run();
                    return;
                case VaultFileState.KeyfileOrphan:
                    // the recovery screen names which orphan the reset stands in
                    this.orphanVaultReset.markOrphanState(fileState);
                    this.state.set(StartupState.Recovery);
                    return;
                case VaultFileState.Present:
                    this.state.set(StartupState.Unlock);
                    return;
                case VaultFileState.Absent:
                    await this.vaultLifecycle.createVault();
                    await this.run();
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[Gate] boot failed', { message });
            this.orphanVaultReset.markBootAsFailed(message);

            this.state.set(StartupState.Recovery);
        }
    }

    public async run(): Promise<void> {
        const bootStart = Date.now();

        this.state.set(StartupState.Booting);

        // re-checked on every run: unlock, restore or recovery may re-enter
        // long after the cold boot cleared the same gate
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

    private static async resetDatabaseIfDevRequested(appConfig: AppConfig): Promise<void> {
        if (!appConfig.isDev || !appConfig.shouldClearDbOnLaunch) {
            return;
        }

        try {
            await Database.reset();
        } catch {
            // dev-only convenience: a failed reset must not block the boot
        }
    }
}

Container.register(
    AppStartup,
    () =>
        new AppStartup(
            StartupState.Booting,
            Container.get(GlobalActivityStatus),
            Container.get(AppConfig),
            Container.get(DeviceCompatibilityVerifier),
            Container.get(Downloader),
            // lazy: the ORM instantiates TherapistRepository itself and is not
            // ready while the startup graph resolves (OrphanVaultResetState builds
            // before Database.initialize)
            () => Container.get(TherapistRepository).getAccessStatus(),
            Container.get(Localization),
            Container.get(AppLogger),
            // lazy: the pipeline resolves the repositories that only exist
            // after Database.initialize (the unlock reached Active)
            () => {
                Container.get(PipelineLifecycle).start();
                Container.get(BackgroundLeaseCoordinator).start();
            },
            Container.get(OrphanVaultResetState),
            Container.get(VaultLifecycle),
        ),
);
