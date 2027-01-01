import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { ModelDownloadFailureMessage } from '@/InferenceModel/Installation/Value/ModelDownloadFailureMessage';
import { Localization } from '@/Localization';
import { type Route, RoutePath } from '@/Navigation';
import { BackgroundLeaseCoordinator, PipelineLifecycle } from '@/Pipeline';
import { TherapistAccessStatus, TherapistRepository } from '@/Repository/TherapistRepository';
import { DeviceCompatibilityVerifier } from '@/Security/DeviceCompatibilityVerifier';
import { DocumentExporter } from '@/ViewModel/Encounter/Export/DocumentExporter';
import { ActivityStatus } from '@/Entity';
import { ActivityBarState } from '@/ViewModel/Activity/ActivityBarState';
import { BrokenVaultState } from './Recovery/BrokenVaultState';
import { ColdBootCollection } from './Value/ColdBootCollection';
import { SessionEntry } from './Value/SessionEntry';
import { VaultFileState, VaultFileStore } from './VaultFileStore';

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
}

/**
 * AppStartup – The app startup, end to end: a one-shot cold-boot sequence
 * (device gate, vault classification) then the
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
        private readonly activityStatus: ActivityBarState,
        private readonly downloader: Downloader,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
        private readonly coldBoot: ColdBootCollection,
        private readonly sessionEntry: SessionEntry,
    ) {
        this.state = observable<StartupState>(initialState);
    }

    /** Named route a startup state must land on; null while booting (the gate keeps its launch screen). */
    public static routeFor(state: StartupState): Route | null {
        switch (state) {
            case StartupState.Booting:
                return null;
            case StartupState.HardwareRejected:
                return RoutePath.INCOMPATIBLE;
            case StartupState.Unlock:
                return RoutePath.UNLOCK;
            case StartupState.Recovery:
                return RoutePath.RECOVERY;
            case StartupState.Onboarding:
                return RoutePath.ONBOARDING;
            case StartupState.Ready:
                return RoutePath.HOME;
        }
    }

    /** One-shot cold boot: device gate, then the vault
        files' classification decides between unlock, recovery and first-install
        creation. */
    public async start(): Promise<void> {
        this.coldBoot.documentExporter.sweepCache();

        if (!this.coldBoot.deviceGate.isCompatible()) {
            this.state.set(StartupState.HardwareRejected);
            return;
        }

        try {
            const fileState = await this.coldBoot.vaultLifecycle.getFileState();
            switch (fileState) {
                case VaultFileState.SetupInterrupted:
                    // The keyfile is written before any vault data, so a
                    // database without it is empty by construction: wiping it
                    // is lossless, and a reload before the finalize restarts
                    // onboarding instead of stranding the user on a reset screen.
                    this.logger.warn('[Gate] wiping an interrupted empty vault');
                    await this.coldBoot.vaultLifecycle.resetVaultFiles();
                    await this.coldBoot.vaultLifecycle.createVault();
                    await this.run();
                    return;
                case VaultFileState.KeyfileOrphan:
                    // the recovery screen names which orphan the reset stands in
                    this.coldBoot.orphanRecovery.markOrphanState(fileState);
                    this.state.set(StartupState.Recovery);
                    return;
                case VaultFileState.Present:
                    await this.coldBoot.vaultLifecycle.excludeVaultFiles();
                    this.state.set(StartupState.Unlock);
                    return;
                case VaultFileState.Absent:
                    await this.coldBoot.vaultLifecycle.createVault();
                    await this.run();
            }
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[Gate] boot failed', {
                message,
                errorDetails: error instanceof Error ? error.stack : undefined,
            });
            this.coldBoot.orphanRecovery.markBootAsFailed(message);

            this.state.set(StartupState.Recovery);
        }
    }

    public async run(): Promise<void> {
        const bootStart = Date.now();

        this.state.set(StartupState.Booting);

        // re-checked on every run: unlock, restore or recovery may re-enter
        // long after the cold boot cleared the same gate
        const compatible = this.coldBoot.deviceGate.isCompatible();
        if (!compatible) {
            this.state.set(StartupState.HardwareRejected);
            return;
        }

        const status = await this.sessionEntry.getAccessStatus();
        switch (status) {
            case TherapistAccessStatus.Active:
                this.state.set(StartupState.Ready);
                this.sessionEntry.startPipeline();
                return;
            case TherapistAccessStatus.NoTherapist:
                break;
        }

        this.state.set(StartupState.Onboarding);
        await this.downloadSpeakerId(bootStart);
    }

    public get state$(): Observable<StartupState> {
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
            Container.get(ActivityBarState),
            Container.get(Downloader),
            Container.get(Localization),
            Container.get(AppLogger),
            new ColdBootCollection(
                Container.get(DeviceCompatibilityVerifier),
                Container.get(VaultFileStore),
                Container.get(BrokenVaultState),
                Container.get(DocumentExporter),
            ),
            new SessionEntry(
                // lazy: the ORM instantiates TherapistRepository itself and is not
                // ready while the startup graph resolves (BrokenVaultState builds
                // before Database.initialize)
                () => Container.get(TherapistRepository).getAccessStatus(),
                // lazy: the pipeline resolves the repositories that only exist
                // after Database.initialize (the unlock reached Active)
                () => {
                    Container.get(PipelineLifecycle).start();
                    Container.get(BackgroundLeaseCoordinator).start();
                },
            ),
        ),
);
