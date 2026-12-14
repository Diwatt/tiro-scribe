import type { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { Localization } from '@/Localization';
import { AppStartup, StartupState } from '@/State/Start/AppStartup';
import { GlobalActivityStatus, ActivityStatus } from '@/State/GlobalActivityStatus';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { DeviceCompatibilityVerifier } from '@/Security/DeviceCompatibilityVerifier';
import { TherapistAccessStatus } from '@/Repository/TherapistRepository';
import { VaultFileState, VaultLifecycle } from '@/State/Start/VaultLifecycle';

jest.mock('@/Database/Database', () => ({
    Database: { reset: jest.fn(), initialize: jest.fn() },
}));

const mockTherapistRepository = { getAccessStatus: jest.fn() };
const mockDownloader = { download: jest.fn() };
const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const mockAppConfig = { isDev: false, shouldClearDbOnLaunch: false };
const mockRecoveryState = { markBootAsFailed: jest.fn(), markOrphanState: jest.fn() };
const mockVaultLifecycle = {
    getFileState: jest.fn(),
    createVault: jest.fn(),
    resetVaultFiles: jest.fn(),
};

const makeDownloadStub = () => ({
    state$: {
        onChange: (cb: (arg: { value: DownloadState }) => void) => {
            // Initially in downloading state
            setTimeout(() => cb({ value: DownloadState.Completed }), 100);
        },
    },
    progress$: { onChange: () => {} },
    getState: () => DownloadState.Downloading,
    getError: () => undefined,
});

describe('AppStartup', () => {
    let activityStatus: GlobalActivityStatus;
    let orchestrator: AppStartup;
    const pipelineStart = jest.fn();

    const makeOrchestrator = (isCompatible = true): AppStartup =>
        new AppStartup(
            StartupState.Booting,
            activityStatus,
            mockAppConfig as never,
            { isCompatible: jest.fn(() => isCompatible) } as unknown as DeviceCompatibilityVerifier,
            mockDownloader as unknown as Downloader,
            mockTherapistRepository.getAccessStatus,
            Container.get(Localization),
            mockLogger as unknown as AppLogger,
            pipelineStart,
            mockRecoveryState as never,
            mockVaultLifecycle as never,
        );

    beforeEach(() => {
        jest.useFakeTimers();

        Container.register(GlobalActivityStatus, () => new GlobalActivityStatus(), true);
        activityStatus = Container.get(GlobalActivityStatus);
        activityStatus.reset();

        // ensure the language subsystem returns predictable strings
        Container.get(Localization).getTranslationFunctions('en');

        // stub the therapist repository so we don't hit a real database
        mockTherapistRepository.getAccessStatus.mockReset().mockResolvedValue(TherapistAccessStatus.NoTherapist);
        mockDownloader.download.mockReset().mockResolvedValue(makeDownloadStub() as never);
        mockLogger.debug.mockReset();
        mockLogger.info.mockReset();
        mockLogger.warn.mockReset();
        mockLogger.error.mockReset();
        pipelineStart.mockReset();
        mockAppConfig.isDev = false;
        mockAppConfig.shouldClearDbOnLaunch = false;
        mockRecoveryState.markBootAsFailed.mockReset();
        mockRecoveryState.markOrphanState.mockReset();
        mockVaultLifecycle.getFileState.mockReset().mockResolvedValue(VaultFileState.Present);
        mockVaultLifecycle.createVault.mockReset().mockResolvedValue(undefined);
        mockVaultLifecycle.resetVaultFiles.mockReset().mockResolvedValue(undefined);
        jest.mocked(Database.reset).mockReset().mockResolvedValue(undefined);

        orchestrator = makeOrchestrator();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('shows a pending startup status and hides it after 5 seconds', async () => {
        await orchestrator.run();

        expect(activityStatus.getStatus()).toBe(ActivityStatus.Pending);
        // download progress may override the initial start message in our stub
        expect(activityStatus.getMessage()).toMatch(/Starting|Downloading/);

        // fast-forward the auto-hide delay
        jest.advanceTimersByTime(5000);
        // after the delay the bar should no longer be pending; depending on
        // whether the download finished success may be shown otherwise the
        // reset will have hidden the bar entirely.
        expect(activityStatus.getStatus()).not.toBe(ActivityStatus.Pending);
    });

    it('triggers speaker model download and shows success after boot timer', async () => {
        await orchestrator.run();

        // download begins immediately; we should see a pending state (shared slot)
        expect(activityStatus.getStatus()).toBe(ActivityStatus.Pending);

        // advance past the startup notification (5s) – at that moment the
        // success message should be shown and auto-hide scheduled for 3s later
        jest.advanceTimersByTime(5000);
        expect(activityStatus.getStatus()).toBe(ActivityStatus.Success);
        expect(activityStatus.getMessage()).toMatch(/Speaker model downloaded/);

        jest.advanceTimersByTime(3000);
        expect(activityStatus.getStatus()).toBe(ActivityStatus.Ready);
    });

    it('shows success immediately if download completes after boot delay', async () => {
        // override the downloader stub to resolve only once we manually trigger
        // the completion via state change.  We capture the onChange callback so
        // we can simulate progress later if needed.
        let stateCb: ((arg: { value: DownloadState }) => void) | undefined;
        let currentState = DownloadState.Downloading;
        mockDownloader.download.mockResolvedValueOnce({
            state$: { onChange: (cb: (arg: { value: DownloadState }) => void) => { stateCb = cb; } },
            progress$: { onChange: () => {} },
            getState: () => currentState,
            getError: () => undefined,
        } as never);

        // helper to complete later
        const completeDownload = () => {
            currentState = DownloadState.Completed;
            stateCb?.({ value: DownloadState.Completed });
        };

        await orchestrator.run();
        expect(activityStatus.getStatus()).toBe(ActivityStatus.Pending);

        // move past the booting interval
        jest.advanceTimersByTime(5000);
        // since the download promise hasn't resolved yet, the initial
        // auto-hide timer will reset the status to ready.
        // download has not completed yet, so status remains Pending
        expect(activityStatus.getStatus()).toBe(ActivityStatus.Pending);

        // now complete the download
        completeDownload();
        // flush any pending microtasks
        await Promise.resolve();

        // after download completes the status should show success (scheduled
        // via showSuccess since the boot delay has elapsed)
        expect(activityStatus.getStatus()).toBe(ActivityStatus.Success);
    });

    it('rejects the device before reading the vault when the hardware gate fails', async () => {
        orchestrator = makeOrchestrator(false);

        await orchestrator.run();

        expect(orchestrator.stateObservable.get()).toBe(StartupState.HardwareRejected);
        expect(mockTherapistRepository.getAccessStatus).not.toHaveBeenCalled();
        expect(mockDownloader.download).not.toHaveBeenCalled();
        expect(pipelineStart).not.toHaveBeenCalled();
    });

    it('updates state$ to Onboarding when no active session exists', async () => {
        await orchestrator.run();
        expect(orchestrator.stateObservable.get()).toBe(StartupState.Onboarding);
    });

    it('sets Ready state when a session already exists', async () => {
        mockTherapistRepository.getAccessStatus.mockResolvedValue(TherapistAccessStatus.Active);

        await orchestrator.run();
        expect(orchestrator.stateObservable.get()).toBe(StartupState.Ready);
    });

    it('starts the pipeline when the session is active', async () => {
        mockTherapistRepository.getAccessStatus.mockResolvedValue(TherapistAccessStatus.Active);

        await orchestrator.run();

        expect(pipelineStart).toHaveBeenCalledTimes(1);
    });

    it('never starts the pipeline without an active session', async () => {
        mockTherapistRepository.getAccessStatus.mockResolvedValue(TherapistAccessStatus.NoTherapist);

        await orchestrator.run();

        expect(pipelineStart).not.toHaveBeenCalled();
    });

    it('routes to Restore when the key is gone from an accessible keychain, never onboarding', async () => {
        mockTherapistRepository.getAccessStatus.mockResolvedValue(TherapistAccessStatus.KeyMissing);

        await orchestrator.run();
        expect(orchestrator.stateObservable.get()).toBe(StartupState.Restore);
    });

    it('routes to VaultInaccessible when the keychain is unreadable and never onboards or downloads', async () => {
        mockTherapistRepository.getAccessStatus.mockResolvedValue(TherapistAccessStatus.VaultInaccessible);

        await orchestrator.run();
        expect(orchestrator.stateObservable.get()).toBe(StartupState.VaultInaccessible);
        expect(mockDownloader.download).not.toHaveBeenCalled();
    });

    it('surfaces the wifi-required refusal in the speaker download status', async () => {
        mockDownloader.download.mockRejectedValueOnce(new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired));

        await orchestrator.run();

        expect(activityStatus.getStatus()).toBe(ActivityStatus.Error);
        expect(activityStatus.getMessage()).toBe('Connect to Wi-Fi to download the model');
    });

    it('surfaces the offline refusal in the speaker download status', async () => {
        mockDownloader.download.mockRejectedValueOnce(new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline));

        await orchestrator.run();

        expect(activityStatus.getStatus()).toBe(ActivityStatus.Error);
        expect(activityStatus.getMessage()).toBe('No internet connection. The download resumes when you are back online');
    });

    it('keeps the generic speaker failure message for non-network errors', async () => {
        mockDownloader.download.mockRejectedValueOnce(new Error('boom'));

        await orchestrator.run();

        expect(activityStatus.getStatus()).toBe(ActivityStatus.Error);
        expect(activityStatus.getMessage()).toBe('Failed to download speaker model');
    });

    describe('cold boot', () => {
        it('rejects the device before reading the vault files', async () => {
            orchestrator = makeOrchestrator(false);

            await orchestrator.start();

            expect(orchestrator.stateObservable.get()).toBe(StartupState.HardwareRejected);
            expect(mockVaultLifecycle.getFileState).not.toHaveBeenCalled();
            expect(mockVaultLifecycle.createVault).not.toHaveBeenCalled();
        });

        it('lands on unlock when the vault files are coherent', async () => {
            await orchestrator.start();

            expect(orchestrator.stateObservable.get()).toBe(StartupState.Unlock);
            expect(mockRecoveryState.markOrphanState).not.toHaveBeenCalled();
            expect(mockVaultLifecycle.createVault).not.toHaveBeenCalled();
        });

        it('wipes an interrupted setup vault, creates a fresh one and lands on onboarding', async () => {
            mockVaultLifecycle.getFileState.mockResolvedValue(VaultFileState.SetupInterrupted);

            await orchestrator.start();

            expect(mockVaultLifecycle.resetVaultFiles).toHaveBeenCalledTimes(1);
            expect(mockVaultLifecycle.createVault).toHaveBeenCalledTimes(1);
            expect(mockTherapistRepository.getAccessStatus).toHaveBeenCalledTimes(1);
            expect(orchestrator.stateObservable.get()).toBe(StartupState.Onboarding);
            expect(mockRecoveryState.markOrphanState).not.toHaveBeenCalled();
            expect(mockLogger.warn).toHaveBeenCalledWith('[Gate] wiping an interrupted empty vault');
        });

        it('lands on recovery for a keyfile-orphan vault and names the orphan', async () => {
            mockVaultLifecycle.getFileState.mockResolvedValue(VaultFileState.KeyfileOrphan);

            await orchestrator.start();

            expect(orchestrator.stateObservable.get()).toBe(StartupState.Recovery);
            expect(mockRecoveryState.markOrphanState).toHaveBeenCalledWith(VaultFileState.KeyfileOrphan);
            expect(mockVaultLifecycle.createVault).not.toHaveBeenCalled();
        });

        it('creates the first vault on an absent file state and resolves the session right after', async () => {
            mockVaultLifecycle.getFileState.mockResolvedValue(VaultFileState.Absent);

            await orchestrator.start();

            expect(mockVaultLifecycle.createVault).toHaveBeenCalledTimes(1);
            expect(mockTherapistRepository.getAccessStatus).toHaveBeenCalledTimes(1);
            expect(orchestrator.stateObservable.get()).toBe(StartupState.Onboarding);
        });

        it('carries a boot failure to the recovery state with its detail', async () => {
            mockVaultLifecycle.getFileState.mockRejectedValue(new Error('Database key does not match'));

            await orchestrator.start();

            expect(orchestrator.stateObservable.get()).toBe(StartupState.Recovery);
            expect(mockRecoveryState.markBootAsFailed).toHaveBeenCalledWith('Database key does not match');
            expect(mockLogger.error).toHaveBeenCalledWith('[Gate] boot failed', { message: 'Database key does not match' });
        });

        it('resets the database only for a dev run that asks for it', async () => {
            mockAppConfig.isDev = true;
            mockAppConfig.shouldClearDbOnLaunch = true;

            await orchestrator.start();

            expect(Database.reset).toHaveBeenCalledTimes(1);
        });

        it('never resets the database outside a dev run or without the flag', async () => {
            mockAppConfig.isDev = true;
            mockAppConfig.shouldClearDbOnLaunch = false;
            await orchestrator.start();

            mockAppConfig.isDev = false;
            mockAppConfig.shouldClearDbOnLaunch = true;
            await makeOrchestrator().start();

            expect(Database.reset).not.toHaveBeenCalled();
        });

        it('continues the boot when the dev reset fails', async () => {
            jest.mocked(Database.reset).mockRejectedValue(new Error('locked'));
            mockAppConfig.isDev = true;
            mockAppConfig.shouldClearDbOnLaunch = true;

            await orchestrator.start();

            expect(orchestrator.stateObservable.get()).toBe(StartupState.Unlock);
            expect(mockRecoveryState.markBootAsFailed).not.toHaveBeenCalled();
        });
    });

    describe('routeFor', () => {
        it.each([
            [StartupState.Booting, null],
            [StartupState.HardwareRejected, '/incompatible'],
            [StartupState.Unlock, '/unlock'],
            [StartupState.Recovery, '/recovery'],
            [StartupState.Onboarding, '/onboarding'],
            [StartupState.Ready, '/main'],
            [StartupState.Restore, '/restore'],
            [StartupState.VaultInaccessible, '/vault-inaccessible'],
        ])('maps %s to %s', (state, route) => {
            expect(AppStartup.routeFor(state)).toBe(route);
        });
    });
});
