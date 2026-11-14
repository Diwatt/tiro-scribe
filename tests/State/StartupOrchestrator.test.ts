import type { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { StartupOrchestrator, StartupState } from '@/State/StartupOrchestrator';
import { GlobalActivityStatus, ActivityStatus } from '@/State/GlobalActivityStatus';
import { Downloader } from '@/InferenceModel/Downloader';
import { DownloadState } from '@/InferenceModel/Download/Type';
import { DeviceCompatibilityGate } from '@/Security/DeviceCompatibilityGate';
import { TherapistSessionStatus } from '@/Repository/TherapistRepository';

const mockTherapistRepository = { getSessionStatus: jest.fn() };
const mockDownloader = { download: jest.fn() };
const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };

const makeExecutorStub = () => ({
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

describe('StartupOrchestrator', () => {
    let activityStatus: GlobalActivityStatus;
    let orchestrator: StartupOrchestrator;

    const makeOrchestrator = (): StartupOrchestrator =>
        new StartupOrchestrator(
            StartupState.Booting,
            activityStatus,
            { isCompatible: jest.fn(() => true) } as unknown as DeviceCompatibilityGate,
            mockDownloader as unknown as Downloader,
            mockTherapistRepository.getSessionStatus,
            Container.get(Localization),
            mockLogger as unknown as AppLogger,
        );

    beforeEach(() => {
        jest.useFakeTimers();

        Container.register(GlobalActivityStatus, () => new GlobalActivityStatus(), true);
        activityStatus = Container.get(GlobalActivityStatus);
        activityStatus.reset();

        // ensure the language subsystem returns predictable strings
        Container.get(Localization).getTranslationFunctions('en');

        // stub the therapist repository so we don't hit a real database
        mockTherapistRepository.getSessionStatus.mockReset().mockResolvedValue(TherapistSessionStatus.NoTherapist);
        mockDownloader.download.mockReset().mockResolvedValue(makeExecutorStub() as never);
        mockLogger.debug.mockReset();
        mockLogger.info.mockReset();
        mockLogger.warn.mockReset();
        mockLogger.error.mockReset();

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

    it('updates state$ to Onboarding when no active session exists', async () => {
        await orchestrator.run();
        expect(orchestrator.stateObservable.get()).toBe(StartupState.Onboarding);
    });

    it('sets Ready state when a session already exists', async () => {
        mockTherapistRepository.getSessionStatus.mockResolvedValue(TherapistSessionStatus.Active);

        await orchestrator.run();
        expect(orchestrator.stateObservable.get()).toBe(StartupState.Ready);
    });

    it('routes to Restore when the key is gone from an accessible keychain, never onboarding', async () => {
        mockTherapistRepository.getSessionStatus.mockResolvedValue(TherapistSessionStatus.KeyMissing);

        await orchestrator.run();
        expect(orchestrator.stateObservable.get()).toBe(StartupState.Restore);
    });

    it('routes to VaultInaccessible when the keychain is unreadable and never onboards or downloads', async () => {
        mockTherapistRepository.getSessionStatus.mockResolvedValue(TherapistSessionStatus.VaultInaccessible);

        await orchestrator.run();
        expect(orchestrator.stateObservable.get()).toBe(StartupState.VaultInaccessible);
        expect(mockDownloader.download).not.toHaveBeenCalled();
    });
});
