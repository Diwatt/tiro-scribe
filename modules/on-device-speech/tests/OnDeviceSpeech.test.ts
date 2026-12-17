import { requireNativeModule } from 'expo-modules-core';
import { NativeOnDeviceSpeech } from '../src/NativeOnDeviceSpeech';
import { OnDeviceSpeech } from '../src/OnDeviceSpeech';
import { SpeechAssetStatus } from '../src/Value/SpeechAssetStatus';
import { SpeechEngine } from '../src/Value/SpeechEngine';
import { SpeechErrorCode } from '../src/Value/SpeechErrorCode';
import { SpeechStatement } from '../src/Value/SpeechStatement';
import { TranscriptionOptions } from '../src/Value/TranscriptionOptions';

jest.mock('expo-modules-core', () => ({ requireNativeModule: jest.fn() }));

const requireNativeModuleMock = requireNativeModule as jest.Mock;

const makeNativeModule = (): {
    getAvailability: jest.Mock;
    requestLanguageAssets: jest.Mock;
    startTranscription: jest.Mock;
    stop: jest.Mock;
    addListener: jest.Mock;
} => ({
    getAvailability: jest.fn(),
    requestLanguageAssets: jest.fn(),
    startTranscription: jest.fn(),
    stop: jest.fn(),
    addListener: jest.fn(),
});

const capturedListeners = new Map<string, (payload: unknown) => void>();

const captureListenersOf = (nativeModule: ReturnType<typeof makeNativeModule>, remove: jest.Mock): void => {
    nativeModule.addListener.mockImplementation((event: string, listener: (payload: unknown) => void) => {
        capturedListeners.set(event, listener);

        return Promise.resolve({ remove });
    });
};

describe(OnDeviceSpeech, () => {
    beforeEach(() => {
        requireNativeModuleMock.mockReset();
        capturedListeners.clear();
    });

    it('maps the native availability onto the facade dataclass', async () => {
        const nativeModule = makeNativeModule();
        nativeModule.getAvailability.mockResolvedValue({
            isOnDeviceAvailable: true,
            status: 'installed',
            installedLanguages: ['fr-FR'],
            pendingLanguages: [],
            supportedLanguages: ['fr-FR', 'en-US'],
        });
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        const availability = await speech.getAvailability('fr-FR');

        expect(nativeModule.getAvailability).toHaveBeenCalledWith('fr-FR', SpeechEngine.SpeechTranscriber);
        expect(availability.status).toBe(SpeechAssetStatus.Installed);
        expect(availability.hasLocaleInstalled('fr-FR')).toBe(true);
        expect(availability.hasLocaleInstalled('en-US')).toBe(false);
        expect(availability.hasLocaleSupported('fr-FR')).toBe(true);
        expect(availability.hasLocaleSupported('de-DE')).toBe(false);
    });

    it('runs one transcription to its native end', async () => {
        const nativeModule = makeNativeModule();
        const remove = jest.fn();
        captureListenersOf(nativeModule, remove);
        nativeModule.startTranscription.mockImplementation(async () => {
            capturedListeners.get(NativeOnDeviceSpeech.END_EVENT)?.({});
        });
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        await expect(speech.transcribe('/data/files/podcast_16k.wav', 'fr-FR')).resolves.toBeUndefined();

        expect(nativeModule.startTranscription).toHaveBeenCalledWith(
            '/data/files/podcast_16k.wav',
            'fr-FR',
            expect.objectContaining({ engine: 'speech-transcriber' }),
        );
        expect(remove).toHaveBeenCalledTimes(2);
    });

    it('forwards the transcription options to the native module', async () => {
        const nativeModule = makeNativeModule();
        captureListenersOf(nativeModule, jest.fn());
        nativeModule.startTranscription.mockImplementation(async () => {
            capturedListeners.get(NativeOnDeviceSpeech.END_EVENT)?.({});
        });
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        await speech.transcribe(
            '/data/files/podcast_16k.wav',
            'fr-FR',
            new TranscriptionOptions(SpeechEngine.DictationTranscriber, true, false),
        );

        expect(nativeModule.startTranscription).toHaveBeenCalledWith('/data/files/podcast_16k.wav', 'fr-FR', {
            engine: 'dictation-transcriber',
            pacedRealTime: true,
            segmentedSession: false,
            isNativeFileFeed: false,
        });
    });

    it('rejects with the native failure code and message', async () => {
        const nativeModule = makeNativeModule();
        captureListenersOf(nativeModule, jest.fn());
        nativeModule.startTranscription.mockImplementation(async () => {
            capturedListeners.get(NativeOnDeviceSpeech.ERROR_EVENT)?.({ code: 'FEED_FAILED', message: 'boom' });
        });
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        await expect(speech.transcribe('/data/files/podcast_16k.wav', 'fr-FR')).rejects.toMatchObject({
            code: SpeechErrorCode.FeedFailed,
            message: 'boom',
        });
    });

    it('falls back to ENGINE_FAILED when the failure payload leaves the contract', async () => {
        const nativeModule = makeNativeModule();
        captureListenersOf(nativeModule, jest.fn());
        nativeModule.startTranscription.mockImplementation(async () => {
            capturedListeners.get(NativeOnDeviceSpeech.ERROR_EVENT)?.({ code: 42, message: null });
        });
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        await expect(speech.transcribe('/data/files/podcast_16k.wav', 'fr-FR')).rejects.toMatchObject({
            code: SpeechErrorCode.EngineFailed,
        });
    });

    it('removes its run subscriptions when the native start fails', async () => {
        const nativeModule = makeNativeModule();
        const remove = jest.fn();
        captureListenersOf(nativeModule, remove);
        nativeModule.startTranscription.mockRejectedValue(new Error('SESSION_BUSY'));
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        await expect(speech.transcribe('/data/files/podcast_16k.wav', 'fr-FR')).rejects.toThrow('SESSION_BUSY');

        expect(remove).toHaveBeenCalledTimes(2);
    });

    it('rejects a second run while one is in flight', async () => {
        const nativeModule = makeNativeModule();
        captureListenersOf(nativeModule, jest.fn());
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        const first = speech.transcribe('/data/files/podcast_16k.wav', 'fr-FR');
        await expect(speech.transcribe('/data/files/podcast_16k.wav', 'fr-FR')).rejects.toMatchObject({
            code: SpeechErrorCode.SessionBusy,
        });
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        capturedListeners.get(NativeOnDeviceSpeech.END_EVENT)?.({});

        await expect(first).resolves.toBeUndefined();
        expect(nativeModule.startTranscription).toHaveBeenCalledTimes(1);
    });

    it('subscribes to the statement event and maps the native record', async () => {
        const nativeModule = makeNativeModule();
        const remove = jest.fn();
        captureListenersOf(nativeModule, remove);
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();
        const statements: SpeechStatement[] = [];

        const subscription = await speech.onStatement((statement) => statements.push(statement));
        capturedListeners.get(NativeOnDeviceSpeech.STATEMENT_EVENT)?.({
            text: 'bonjour',
            startMs: 0,
            endMs: 500,
            words: [{ text: 'bonjour', startMs: 0, endMs: 500, confidence: 0.9 }],
        });

        expect(statements).toHaveLength(1);
        expect(statements[0].text).toBe('bonjour');
        expect(statements[0].words[0].confidence).toBe(0.9);
        subscription.remove();
        expect(remove).toHaveBeenCalledTimes(1);
    });

    it('rejects a native statement that leaves the contract', async () => {
        const nativeModule = makeNativeModule();
        captureListenersOf(nativeModule, jest.fn());
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();
        await speech.onStatement(() => undefined);

        expect(() =>
            capturedListeners.get(NativeOnDeviceSpeech.STATEMENT_EVENT)?.({ text: 'bonjour', startMs: 'zero', endMs: 500, words: [] }),
        ).toThrow();
    });

    it('maps the native hypothesis onto the partial listener', async () => {
        const nativeModule = makeNativeModule();
        captureListenersOf(nativeModule, jest.fn());
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();
        const onPartial = jest.fn();

        await speech.onPartial(onPartial);
        capturedListeners.get(NativeOnDeviceSpeech.PARTIAL_EVENT)?.({ text: 'bonjour' });

        expect(onPartial).toHaveBeenCalledWith('bonjour');
    });

    it('forwards the language asset request and returns the typed status', async () => {
        const nativeModule = makeNativeModule();
        nativeModule.requestLanguageAssets.mockResolvedValue('installed');
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        await expect(speech.requestLanguageAssets('fr-FR', SpeechEngine.DictationTranscriber)).resolves.toBe(
            SpeechAssetStatus.Installed,
        );
        expect(nativeModule.requestLanguageAssets).toHaveBeenCalledWith('fr-FR', SpeechEngine.DictationTranscriber);
    });

    it('rejects an availability payload that leaves the contract', async () => {
        const nativeModule = makeNativeModule();
        nativeModule.getAvailability.mockResolvedValue({
            isOnDeviceAvailable: 'yes',
            status: 'installed',
            installedLanguages: [],
            pendingLanguages: [],
            supportedLanguages: [],
        });
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        await expect(speech.getAvailability('fr-FR')).rejects.toThrow();
    });

    it('forwards the stop call', async () => {
        const nativeModule = makeNativeModule();
        requireNativeModuleMock.mockReturnValue(nativeModule);
        const speech = new OnDeviceSpeech();

        await speech.stop();

        expect(nativeModule.stop).toHaveBeenCalledTimes(1);
    });

    it('reports the native module as unavailable when the lazy load fails', async () => {
        requireNativeModuleMock.mockImplementation(() => {
            throw new Error('boom');
        });
        const speech = new OnDeviceSpeech();

        await expect(speech.stop()).rejects.toThrow('OnDeviceSpeech native module unavailable');
    });

    it('reports the native module as unavailable when the load returns nothing', async () => {
        requireNativeModuleMock.mockReturnValue(undefined);
        const speech = new OnDeviceSpeech();

        await expect(speech.stop()).rejects.toThrow('OnDeviceSpeech native module initialization failed unexpectedly');
    });
});
