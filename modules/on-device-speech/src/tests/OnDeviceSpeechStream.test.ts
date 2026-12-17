import type { NativeOnDeviceSpeech } from '../NativeOnDeviceSpeech';
import { NativeOnDeviceSpeech as NativeEvents } from '../NativeOnDeviceSpeech';
import { OnDeviceSpeech } from '../OnDeviceSpeech';
import { SpeechException } from '../SpeechException';
import { SpeechErrorCode } from '../Value/SpeechErrorCode';
import { TranscriptionOptions } from '../Value/TranscriptionOptions';

/** One subscription the fake native module handed out, with its removal flag. */
class FakeSubscription {
    public isRemoved = false;

    public readonly subscription = {
        remove: () => {
            this.isRemoved = true;
        },
    };
}

/** The native module double: records the calls and lets the test fire the two
 * events that complete a run. */
class FakeNativeModule {
    public readonly finishStream = jest.fn(async (): Promise<void> => undefined);
    public readonly getAvailability = jest.fn(async (): Promise<unknown> => ({}));
    public readonly pushPcm = jest.fn(async (_pcm: Uint8Array): Promise<void> => undefined);
    public readonly requestLanguageAssets = jest.fn(async (): Promise<string> => 'installed');
    public readonly startStream = jest.fn(async (): Promise<void> => undefined);
    public readonly startTranscription = jest.fn(async (): Promise<void> => undefined);
    public readonly stop = jest.fn(async (): Promise<void> => undefined);

    public subscriptions: FakeSubscription[] = [];

    private listeners = new Map<string, Array<(payload: unknown) => void>>();

    public readonly subscribe = jest.fn(
        async (event: string, listener: (payload: unknown) => void): Promise<{ remove: () => void }> => {
            const current = this.listeners.get(event) ?? [];
            current.push(listener);
            this.listeners.set(event, current);
            const created = new FakeSubscription();
            this.subscriptions.push(created);

            return created.subscription;
        },
    );

    public emit(event: string, payload?: unknown): void {
        for (const listener of this.listeners.get(event) ?? []) {
            listener(payload);
        }
    }

    public asNative(): NativeOnDeviceSpeech {
        return this as unknown as NativeOnDeviceSpeech;
    }
}

describe('OnDeviceSpeech stream', () => {
    let native: FakeNativeModule;
    let speech: OnDeviceSpeech;

    beforeEach(() => {
        native = new FakeNativeModule();
        speech = new OnDeviceSpeech(native.asNative());
    });

    it('forwards the pushed PCM until the native end closes the run', async () => {
        await speech.startStream('fr-FR', new TranscriptionOptions());
        const chunk = new Uint8Array([1, 2, 3, 4]);

        await speech.pushPcm(chunk);
        const finishing = speech.finishStream();
        native.emit(NativeEvents.END_EVENT);
        await finishing;

        expect(native.startStream).toHaveBeenCalledWith('fr-FR', new TranscriptionOptions().toNative());
        expect(native.pushPcm).toHaveBeenCalledWith(chunk);
        expect(native.finishStream).toHaveBeenCalledTimes(1);
        expect(native.subscriptions.every((subscription) => subscription.isRemoved)).toBe(true);
    });

    it('rejects the finish on a native failure and frees the run', async () => {
        await speech.startStream('fr-FR');

        const finishing = speech.finishStream();
        native.emit(NativeEvents.ERROR_EVENT, { code: SpeechErrorCode.FeedFailed, message: 'pipe closed' });

        await expect(finishing).rejects.toThrow(SpeechException);
        await expect(speech.pushPcm(new Uint8Array([1, 2]))).rejects.toMatchObject({
            code: SpeechErrorCode.SessionNotRunning,
        });
    });

    it('slices the injected silence into bounded zero chunks', async () => {
        await speech.startStream('fr-FR');

        await speech.pushSilenceSamples(10_000);

        const lengths = native.pushPcm.mock.calls.map(([pcm]) => pcm.byteLength);
        expect(lengths).toEqual([16_000, 4_000]);
        expect(native.pushPcm.mock.calls.flatMap(([pcm]) => [...pcm]).every((byte) => byte === 0)).toBe(true);
    });

    it('refuses PCM before a stream starts', async () => {
        await expect(speech.pushPcm(new Uint8Array([0, 1]))).rejects.toMatchObject({
            code: SpeechErrorCode.SessionNotRunning,
        });
    });

    it('refuses a second stream while one runs', async () => {
        await speech.startStream('fr-FR');

        await expect(speech.startStream('fr-FR')).rejects.toMatchObject({ code: SpeechErrorCode.SessionBusy });
        expect(native.startStream).toHaveBeenCalledTimes(1);
    });

    it('frees the run when the native start fails', async () => {
        native.startStream.mockRejectedValueOnce(new SpeechException('no engine', SpeechErrorCode.UnsupportedDevice));

        await expect(speech.startStream('fr-FR')).rejects.toThrow('no engine');
        expect(native.subscriptions.every((subscription) => subscription.isRemoved)).toBe(true);

        await expect(speech.startStream('fr-FR')).resolves.toBeUndefined();
    });
});
