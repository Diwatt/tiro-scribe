import { SpeakerModelPreparer } from '@/ViewModel/Onboarding/SpeakerModelPreparer';
import { AppLogger } from '@/Core/AppLogger';
import { Localization } from '@/Localization';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { GlobalActivityStatus } from '@/ViewModel/Activity/GlobalActivityStatus';

jest.mock('@/Core/Container', () => ({
    Container: { get: jest.fn(), register: jest.fn() },
}));

describe('SpeakerModelPreparer', () => {
    let downloader: Downloader;
    let globalActivity: GlobalActivityStatus;

    const mockLogger = { error: jest.fn() } as unknown as AppLogger;
    const mockLocalization = {
        getLL: jest.fn(() => ({
            download: {
                speakerModel: () => 'Speaker model',
                speakerModelSuccess: () => 'Speaker model ready',
                speakerModelError: () => 'Speaker model failed',
            },
        })),
    } as unknown as Localization;

    type StateHandler = (event: { value: string }) => void;

    const createExecutor = () => {
        const stateHandlers: StateHandler[] = [];
        const executor = {
            progress$: { onChange: jest.fn() },
            state$: {
                onChange: jest.fn((handler: StateHandler) => {
                    stateHandlers.push(handler);
                }),
            },
            getState: jest.fn(() => 'downloading'),
            getError: jest.fn(),
        };
        const complete = (event: { value: string }) => {
            stateHandlers.forEach((handler) => handler(event));
        };
        return { executor, complete };
    };

    // Pump microtasks until the preparer has subscribed its state handler
    // (one for the progress listener, one for the awaited download promise).
    const waitForStateSubscriptions = async (executor: { state$: { onChange: jest.Mock } }): Promise<void> => {
        for (let rounds = 0; executor.state$.onChange.mock.calls.length < 2 && rounds < 100; rounds += 1) {
            await Promise.resolve();
        }
    };

    const createPreparer = (): SpeakerModelPreparer => new SpeakerModelPreparer(downloader, globalActivity, mockLocalization, mockLogger);

    beforeEach(() => {
        jest.clearAllMocks();
        downloader = { getLocalPath: jest.fn(), download: jest.fn() } as unknown as Downloader;
        globalActivity = { setStatus: jest.fn() } as unknown as GlobalActivityStatus;
    });

    it('downloads the speaker model when it is not stored locally', async () => {
        const getLocalPath = jest.fn().mockResolvedValue(null);
        const { executor, complete } = createExecutor();
        const download = jest.fn().mockResolvedValue(executor);
        (downloader as unknown as { getLocalPath: jest.Mock }).getLocalPath = getLocalPath;
        (downloader as unknown as { download: jest.Mock }).download = download;
        const preparer = createPreparer();

        const pending = preparer.prepare(jest.fn());
        await waitForStateSubscriptions(executor);
        complete({ value: 'completed' });

        await expect(pending).resolves.toBeUndefined();
        expect(getLocalPath).toHaveBeenCalledWith('speaker_id');
        expect(download).toHaveBeenCalledWith('speaker_id');
    });

    it('skips the download when the model is already stored locally', async () => {
        const getLocalPath = jest.fn().mockResolvedValue('/models/speaker_id/model.onnx');
        const download = jest.fn();
        (downloader as unknown as { getLocalPath: jest.Mock }).getLocalPath = getLocalPath;
        (downloader as unknown as { download: jest.Mock }).download = download;
        const preparer = createPreparer();

        await preparer.prepare(jest.fn());

        expect(download).not.toHaveBeenCalled();
    });
});
