import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import { BackgroundLeaseReport } from '@/Pipeline';
import { BackgroundLeaseCoordinator } from '@/Pipeline/Background/BackgroundLeaseCoordinator';
import { ActivityStepJob } from '@/Pipeline/Orchestration/Value/ActivityStepJob';
import { ActivityPhase, PipelineActivityReading } from '@/Pipeline/Orchestration/Value/PipelineActivityReading';
import type { ExecutionGrant, Release } from 'background-execution';
import { ExecutionRequestException, ReleaseCause } from 'background-execution';
import { AppRegistry, AppState } from 'react-native';

describe('BackgroundLeaseCoordinator', () => {
    const REMAINING_TEXT = (count: number) => `${count} séances en attente`;

    const makeLocalization = () =>
        ({
            getLocale: () => 'fr',
            getTranslationFunctions: () => ({
                backgroundExecution: {
                    remainingEncounters: ({ count }: { count: number }) => REMAINING_TEXT(count),
                },
            }),
        }) as never;

    const makeGrant = () => {
        const releasedListeners: Array<(release: Release) => void> = [];
        const grant = {
            isReleased: false,
            updateProgress: jest.fn(),
            release: jest.fn(async () => {
                grant.isReleased = true;
                const release: Release = { cause: ReleaseCause.ReleasedByApp, reason: 'queue_empty' };
                for (const listener of [...releasedListeners]) {
                    listener(release);
                }
            }),
            onReleased: jest.fn((listener: (release: Release) => void) => {
                releasedListeners.push(listener);

                return () => undefined;
            }),
        };

        return grant as unknown as ExecutionGrant;
    };

    const makeDeps = (nbPendingItems: number, nbRemainingEncounters: number) => {
        const grant = makeGrant();
        const execution = {
            assertAvailable: jest.fn(),
            request: jest.fn(async () => grant),
        };
        let onRecordingStarted: () => void = () => undefined;
        let onRecordingStopped: () => void = () => undefined;
        let isRecording = false;
        const recordingStatus = {
            isRecordingInProgress: jest.fn(() => isRecording),
            onRecordingStarted: jest.fn((listener: () => void) => {
                onRecordingStarted = listener;

                return () => undefined;
            }),
            onRecordingStopped: jest.fn((listener: () => void) => {
                onRecordingStopped = listener;

                return () => undefined;
            }),
        };
        let activityListener: ((reading: PipelineActivityReading) => void) = () => undefined;
        let activityReading = PipelineActivityReading.initial();
        const activity = {
            getReading: jest.fn(() => activityReading),
            subscribe: jest.fn((listener: (reading: PipelineActivityReading) => void) => {
                activityListener = listener;

                return () => undefined;
            }),
        };
        let onAppForeground: () => void = () => undefined;
        let onAppBackground: () => void = () => undefined;
        const appStateObserver = {
            onForeground: jest.fn((listener: () => void) => {
                onAppForeground = listener;

                return () => undefined;
            }),
            onBackground: jest.fn((listener: () => void) => {
                onAppBackground = listener;

                return () => undefined;
            }),
        };
        const queueItemRepository = {
            countUnfinishedItems: jest.fn(async () => nbPendingItems),
            countEncountersWithUnfinishedWork: jest.fn(async () => nbRemainingEncounters),
        };

        return {
            grant,
            execution,
            recordingStatus,
            activity,
            appStateObserver,
            queueItemRepository,
            pressRecordingStarted: () => {
                isRecording = true;
                onRecordingStarted();
            },
            pressRecordingStopped: () => {
                isRecording = false;
                onRecordingStopped();
            },
            pressForeground: () => onAppForeground(),
            pressBackground: () => onAppBackground(),
            publishJob: (next: ActivityStepJob | null) => {
                activityReading = new PipelineActivityReading(ActivityPhase.Processing, next, null, null, null, 0);
                activityListener(activityReading);
            },
        };
    };

    const makeLogger = () => ({ info: jest.fn(), debug: jest.fn(), error: jest.fn() });

    const makeKeepAlive = (deps: ReturnType<typeof makeDeps>, logger: ReturnType<typeof makeLogger> = makeLogger()) =>
        new BackgroundLeaseCoordinator(
            deps.execution as never,
            deps.recordingStatus as never,
            deps.activity as never,
            deps.appStateObserver as never,
            deps.queueItemRepository as never,
            makeLocalization(),
            logger as never,
        );

    const flush = async (): Promise<void> => {
        for (let i = 0; i < 8; i += 1) {
            await Promise.resolve();
        }
    };

    it('start() surfaces a missing native module right away', () => {
        const deps = makeDeps(0, 0);
        (deps.execution.assertAvailable as jest.Mock).mockImplementation(() => {
            throw new Error('BackgroundExecution native module unavailable.');
        });

        expect(() => makeKeepAlive(deps).start()).toThrow('BackgroundExecution native module unavailable.');
        expect(deps.recordingStatus.onRecordingStopped).not.toHaveBeenCalled();
    });

    it('a session stop with pending work requests the grant and announces the opening', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        const opened = jest.fn();
        leaseCoordinator.onLeaseOpened(opened);
        leaseCoordinator.start();

        deps.pressRecordingStopped();
        await flush();

        expect(deps.execution.request).toHaveBeenCalledWith({ title: REMAINING_TEXT(2), totalUnits: 4 });
        expect(opened).toHaveBeenCalledTimes(1);
        expect(opened).toHaveBeenCalledWith(BackgroundLeaseReport.SESSION_ENDED);
    });

    it('a session stop with an empty queue never requests the grant', async () => {
        const deps = makeDeps(0, 0);
        const leaseCoordinator = makeKeepAlive(deps);
        const opened = jest.fn();
        leaseCoordinator.onLeaseOpened(opened);
        leaseCoordinator.start();

        deps.pressRecordingStopped();
        await flush();

        expect(deps.execution.request).not.toHaveBeenCalled();
        expect(opened).not.toHaveBeenCalled();
    });

    it('the app leaving the screen with unfinished work requests the grant', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        const opened = jest.fn();
        leaseCoordinator.onLeaseOpened(opened);
        leaseCoordinator.start();

        deps.pressBackground();
        await flush();

        expect(deps.execution.request).toHaveBeenCalledWith({ title: REMAINING_TEXT(2), totalUnits: 4 });
        expect(opened).toHaveBeenCalledWith(BackgroundLeaseReport.APP_BACKGROUNDED);
    });

    it('the app leaving the screen with no unfinished work never requests the grant', async () => {
        const deps = makeDeps(0, 0);
        const leaseCoordinator = makeKeepAlive(deps);
        leaseCoordinator.start();

        deps.pressBackground();
        await flush();

        expect(deps.execution.request).not.toHaveBeenCalled();
    });

    it('a recording in progress owns the wake lock: backgrounding never requests the grant', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        leaseCoordinator.start();

        deps.pressRecordingStarted();
        deps.pressBackground();
        await flush();

        expect(deps.execution.request).not.toHaveBeenCalled();
    });

    it('the app resuming with unfinished work requests the grant', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        const opened = jest.fn();
        leaseCoordinator.onLeaseOpened(opened);
        leaseCoordinator.start();

        deps.pressForeground();
        await flush();

        expect(opened).toHaveBeenCalledWith(BackgroundLeaseReport.APP_RESUMED);
    });

    it('a foreground timeout is retried once the app leaves the screen', async () => {
        const deps = makeDeps(4, 2);
        (deps.execution.request as jest.Mock)
            .mockRejectedValueOnce(
                new ExecutionRequestException('The system did not confirm the processing grant within 10000 ms', 'timeout'),
            )
            .mockImplementation(async () => deps.grant);
        const leaseCoordinator = makeKeepAlive(deps);
        const opened = jest.fn();
        leaseCoordinator.onLeaseOpened(opened);
        leaseCoordinator.start();
        (AppState as { currentState: unknown }).currentState = 'active';

        deps.pressRecordingStopped();
        await flush();
        expect(opened).not.toHaveBeenCalled();

        (AppState as { currentState: unknown }).currentState = 'background';
        deps.pressBackground();
        await flush();

        expect(deps.execution.request).toHaveBeenCalledTimes(2);
        expect(opened).toHaveBeenCalledWith(BackgroundLeaseReport.APP_BACKGROUNDED);
        (AppState as { currentState: unknown }).currentState = null;
    });

    it('a reserved job requests the grant while the app is foreground', async () => {
        const deps = makeDeps(3, 1);
        const leaseCoordinator = makeKeepAlive(deps);
        const opened = jest.fn();
        leaseCoordinator.onLeaseOpened(opened);
        leaseCoordinator.start();

        deps.publishJob(new ActivityStepJob('e-1', StepKey.Asr, 0, 0));
        await flush();

        expect(deps.execution.request).toHaveBeenCalledWith({ title: REMAINING_TEXT(1), totalUnits: 3 });
        expect(opened).toHaveBeenCalledWith(BackgroundLeaseReport.PROCESSING_STARTED);
    });

    it('a job already running when the grant opens still counts when it finishes', async () => {
        const deps = makeDeps(1, 1);
        const leaseCoordinator = makeKeepAlive(deps);
        leaseCoordinator.start();
        const runningJob = new ActivityStepJob('e-1', StepKey.Asr, 0, 0);
        deps.publishJob(runningJob);

        deps.pressRecordingStopped();
        await flush();
        deps.publishJob(null);
        await flush();

        expect(deps.grant.updateProgress).toHaveBeenCalledTimes(1);
        expect(deps.grant.updateProgress).toHaveBeenCalledWith({
            title: REMAINING_TEXT(1),
            completedUnits: 1,
            totalUnits: 1,
        });
    });

    it('every finished job reports the progress one job at a time', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        leaseCoordinator.start();
        deps.pressRecordingStopped();
        await flush();

        deps.publishJob(new ActivityStepJob('e-1', StepKey.Asr, 0, 0)); // the first job is reserved: nothing finished yet
        deps.publishJob(new ActivityStepJob('e-1', StepKey.Asr, 512, 0)); // the first job finished
        deps.publishJob(null); // the second job finished
        await flush();

        expect(deps.grant.updateProgress).toHaveBeenCalledTimes(2);
        expect(deps.grant.updateProgress).toHaveBeenNthCalledWith(1, {
            title: REMAINING_TEXT(2),
            completedUnits: 1,
            totalUnits: 4,
        });
        expect(deps.grant.updateProgress).toHaveBeenNthCalledWith(2, {
            title: REMAINING_TEXT(2),
            completedUnits: 2,
            totalUnits: 4,
        });
    });

    it('an empty queue hands the grant back and the closing announcement follows', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        const closing = jest.fn();
        leaseCoordinator.onLeaseClosing(closing);
        leaseCoordinator.start();
        deps.pressRecordingStopped();
        await flush();
        (deps.queueItemRepository.countEncountersWithUnfinishedWork as jest.Mock).mockResolvedValue(0);

        deps.publishJob(new ActivityStepJob('e-1', StepKey.Asr, 0, 0));
        deps.publishJob(new ActivityStepJob('e-1', StepKey.Asr, 512, 0)); // the first job finished: the queue is out of work
        await flush();

        expect(deps.grant.release).toHaveBeenCalledTimes(1);
        expect(closing).toHaveBeenCalledWith({ cause: ReleaseCause.ReleasedByApp, reason: 'queue_empty' });
        expect(deps.grant.isReleased).toBe(true);
    });

    it('a recording start hands the grant over, the stop that follows requests a fresh one', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        leaseCoordinator.start();
        deps.pressRecordingStopped();
        await flush();
        expect(deps.grant.release).not.toHaveBeenCalled();

        deps.pressRecordingStarted();
        await flush();
        expect(deps.grant.release).toHaveBeenCalledTimes(1);
        expect(deps.execution.request).toHaveBeenCalledTimes(1);

        deps.pressRecordingStopped();
        await flush();
        expect(deps.execution.request).toHaveBeenCalledTimes(2);
    });

    it('stop() hands the grant over: its release resolves the Headless task', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        leaseCoordinator.start();
        deps.pressRecordingStopped();
        await flush();

        leaseCoordinator.stop();
        await flush();

        expect(deps.grant.release).toHaveBeenCalledTimes(1);
        expect(deps.grant.isReleased).toBe(true);
    });

    it('a refused request is logged and leaves the app usable', async () => {
        const deps = makeDeps(4, 2);
        (deps.execution.request as jest.Mock).mockImplementation(async () => {
            throw new Error('The system refused the foreground service start');
        });
        const leaseCoordinator = makeKeepAlive(deps);
        const opened = jest.fn();
        leaseCoordinator.onLeaseOpened(opened);
        leaseCoordinator.start();

        deps.pressRecordingStopped();
        await flush();

        expect(opened).not.toHaveBeenCalled();
    });

    it('a confirmation timeout while the app is foreground is logged as info, not an error', async () => {
        const deps = makeDeps(4, 2);
        (deps.execution.request as jest.Mock).mockImplementation(async () => {
            throw new ExecutionRequestException('The system did not confirm the processing grant within 10000 ms', 'timeout');
        });
        const logger = makeLogger();
        const leaseCoordinator = makeKeepAlive(deps, logger);
        leaseCoordinator.start();
        (AppState as { currentState: unknown }).currentState = 'active';

        deps.pressRecordingStopped();
        await flush();

        expect(logger.info).toHaveBeenCalledWith('[BackgroundLeaseCoordinator] background execution request timed out in foreground', {
            message: 'The system did not confirm the processing grant within 10000 ms',
        });
        expect(logger.error).not.toHaveBeenCalled();
        (AppState as { currentState: unknown }).currentState = null;
    });

    it('a confirmation timeout while the app is in background is still logged as error', async () => {
        const deps = makeDeps(4, 2);
        (deps.execution.request as jest.Mock).mockImplementation(async () => {
            throw new ExecutionRequestException('The system did not confirm the processing grant within 10000 ms', 'timeout');
        });
        const logger = makeLogger();
        const leaseCoordinator = makeKeepAlive(deps, logger);
        leaseCoordinator.start();
        (AppState as { currentState: unknown }).currentState = 'background';

        deps.pressRecordingStopped();
        await flush();

        expect(logger.error).toHaveBeenCalledWith('[BackgroundLeaseCoordinator] background execution request failed', {
            message: 'The system did not confirm the processing grant within 10000 ms',
        });
        expect(logger.info).not.toHaveBeenCalledWith(
            '[BackgroundLeaseCoordinator] background execution request timed out in foreground',
            expect.anything(),
        );
        (AppState as { currentState: unknown }).currentState = null;
    });

    it('a refused request stays an error even while the app is foreground', async () => {
        const deps = makeDeps(4, 2);
        (deps.execution.request as jest.Mock).mockImplementation(async () => {
            throw new ExecutionRequestException('The system refused the continued-processing submission', 'refused');
        });
        const logger = makeLogger();
        const leaseCoordinator = makeKeepAlive(deps, logger);
        leaseCoordinator.start();
        (AppState as { currentState: unknown }).currentState = 'active';

        deps.pressRecordingStopped();
        await flush();

        expect(logger.error).toHaveBeenCalledWith('[BackgroundLeaseCoordinator] background execution request failed', {
            message: 'The system refused the continued-processing submission',
        });
        expect(logger.info).not.toHaveBeenCalledWith(
            '[BackgroundLeaseCoordinator] background execution request timed out in foreground',
            expect.anything(),
        );
        (AppState as { currentState: unknown }).currentState = null;
    });

    it('a released grant stops the progress updates until the next session end', async () => {
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        leaseCoordinator.start();
        deps.pressRecordingStopped();
        await flush();

        (deps.grant as { isReleased: boolean }).isReleased = true;
        deps.publishJob(new ActivityStepJob('e-1', StepKey.Asr, 0, 0));
        deps.publishJob(new ActivityStepJob('e-1', StepKey.Asr, 512, 0));
        await flush();

        expect(deps.grant.updateProgress).not.toHaveBeenCalled();
    });

    it('the Headless task promise holds until the grant releases', async () => {
        let taskProvider: ((taskData?: never) => unknown) | null = null;
        const registerSpy = jest.spyOn(AppRegistry, 'registerHeadlessTask').mockImplementation((_key, provider) => {
            taskProvider = provider;
        });
        const deps = makeDeps(4, 2);
        const leaseCoordinator = makeKeepAlive(deps);
        leaseCoordinator.start();
        deps.pressRecordingStopped();
        await flush();
        expect(taskProvider).not.toBeNull();

        let hasResolved = false;
        const headlessTask = taskProvider!() as () => Promise<void>;
        void headlessTask().then(() => {
            hasResolved = true;
        });
        await flush();
        expect(hasResolved).toBe(false);

        await deps.grant.release();
        await flush();
        expect(hasResolved).toBe(true);

        registerSpy.mockRestore();
    });
});
