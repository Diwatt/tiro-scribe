import { NativeOnDeviceSpeech } from './NativeOnDeviceSpeech';
import { SpeechException } from './SpeechException';
import type { SpeechAssetStatus } from './Value/SpeechAssetStatus';
import { SpeechAvailability } from './Value/SpeechAvailability';
import { SpeechErrorCode } from './Value/SpeechErrorCode';
import { SpeechEngine } from './Value/SpeechEngine';
import { SpeechFailure } from './Value/SpeechFailure';
import { SpeechHypothesis } from './Value/SpeechHypothesis';
import { SpeechStatement } from './Value/SpeechStatement';
import { TranscriptionOptions } from './Value/TranscriptionOptions';

export type SpeechSubscription = { remove: () => void };

/** Facade of the native on-device speech module (docs/LIVE_PIPELINE.md § 5):
 * availability of the OS engine and its language pack, and one transcription
 * run over a device audio file. Strictly offline once the assets are installed;
 * a session never opens a network path. Every native payload crosses the
 * boundary through the schema of its domain class, never a cast. */
export class OnDeviceSpeech {
    /** The engine clock of the pushed PCM: 16 kHz mono int16, the live absorber's format. */
    public static readonly SAMPLE_RATE_HZ = 16_000;
    public static readonly BYTES_PER_SAMPLE = 2;
    /** A silence slice stays far below the pipe buffer and one bridge call. */
    public static readonly MAX_SILENCE_SLICE_MS = 500;

    private completeRun: ((failure: SpeechException | null) => void) | null = null;
    private isRunning = false;
    private runEnded: Promise<SpeechException | null> | null = null;
    private streamSubscriptions: SpeechSubscription[] = [];

    public constructor(private readonly nativeModule: NativeOnDeviceSpeech = new NativeOnDeviceSpeech()) {}

    /** Ends the stream run: the engine finishes on the close of its PCM input and
     * the awaited promise resolves on the end event. */
    public async finishStream(): Promise<void> {
        this.assertStreamRunning();
        try {
            await this.nativeModule.finishStream();
            const failure = await (this.runEnded as Promise<SpeechException | null>);
            if (failure != null) {
                throw failure;
            }
        } finally {
            this.endStreamRun();
        }
    }

    public async getAvailability(
        locale: string,
        engine: SpeechEngine = SpeechEngine.SpeechTranscriber,
    ): Promise<SpeechAvailability> {
        return SpeechAvailability.fromNative(await this.nativeModule.getAvailability(locale, engine));
    }

    public async onPartial(listener: (text: string) => void): Promise<SpeechSubscription> {
        return this.nativeModule.subscribe(NativeOnDeviceSpeech.PARTIAL_EVENT, (payload) => {
            listener(SpeechHypothesis.fromNative(payload).text);
        });
    }

    public async onStatement(listener: (statement: SpeechStatement) => void): Promise<SpeechSubscription> {
        return this.nativeModule.subscribe(NativeOnDeviceSpeech.STATEMENT_EVENT, (payload) => {
            listener(SpeechStatement.fromNative(payload));
        });
    }

    /** Feeds one PCM chunk to the running stream: 16 kHz mono int16, the
     * absorber's format. The call awaits the native write, so a caller that
     * awaits it never outruns the engine pipe. */
    public async pushPcm(pcm: Uint8Array): Promise<void> {
        this.assertStreamRunning();
        await this.nativeModule.pushPcm(pcm);
    }

    /** Injects silence into the engine clock, one bounded slice at a time: a
     * capture gap must keep the word timestamps on the session timeline. */
    public async pushSilenceSamples(nbSamples: number): Promise<void> {
        this.assertStreamRunning();
        const sliceSamples = (OnDeviceSpeech.SAMPLE_RATE_HZ * OnDeviceSpeech.MAX_SILENCE_SLICE_MS) / 1000;
        let remaining = Math.max(0, Math.trunc(nbSamples));
        while (remaining > 0) {
            const count = Math.min(remaining, sliceSamples);
            await this.nativeModule.pushPcm(new Uint8Array(count * OnDeviceSpeech.BYTES_PER_SAMPLE));
            remaining -= count;
        }
    }

    public async requestLanguageAssets(
        locale: string,
        engine: SpeechEngine = SpeechEngine.SpeechTranscriber,
    ): Promise<SpeechAssetStatus> {
        return SpeechAvailability.STATUS_SCHEMA.parse(await this.nativeModule.requestLanguageAssets(locale, engine));
    }

    /** Opens the streaming run the caller feeds chunk by chunk; it must close it
     * with finishStream. A second call while one runs rejects with SESSION_BUSY. */
    public async startStream(locale: string, options: TranscriptionOptions = new TranscriptionOptions()): Promise<void> {
        if (this.isRunning) {
            throw new SpeechException('A speech session is already running', SpeechErrorCode.SessionBusy);
        }
        this.isRunning = true;
        this.completeRun = null;
        this.runEnded = new Promise<SpeechException | null>((resolve) => {
            this.completeRun = resolve;
        });
        this.streamSubscriptions = await this.subscribeRunCompletion((failure) => this.completeRun?.(failure));
        try {
            await this.nativeModule.startStream(locale, options.toNative());
        } catch (error) {
            this.endStreamRun();
            throw error;
        }
    }

    /** Ends the current run: the pending transcribe resolves on the native end.
     * Does nothing when no run is in flight. */
    public async stop(): Promise<void> {
        return this.nativeModule.stop();
    }

    /** Runs one transcription to the native end and resolves there, so the
     * awaited promise always means "this run is over"; a native failure rejects
     * with its code, never with a bare timeout. */
    public async transcribe(
        filePath: string,
        locale: string,
        options: TranscriptionOptions = new TranscriptionOptions(),
    ): Promise<void> {
        if (this.isRunning) {
            throw new SpeechException('A transcription session is already running', SpeechErrorCode.SessionBusy);
        }
        this.isRunning = true;
        let completeRun: (failure: SpeechException | null) => void = () => undefined;
        const ended = new Promise<SpeechException | null>((resolve) => {
            completeRun = resolve;
        });
        const subscriptions = await this.subscribeRunCompletion(completeRun);
        try {
            await this.nativeModule.startTranscription(filePath, locale, options.toNative());
            const failure = await ended;
            if (failure != null) {
                throw failure;
            }
        } finally {
            this.isRunning = false;
            OnDeviceSpeech.removeSubscriptions(subscriptions);
        }
    }

    private assertStreamRunning(): void {
        if (!this.isRunning || this.runEnded === null) {
            throw new SpeechException('No speech stream is running', SpeechErrorCode.SessionNotRunning);
        }
    }

    private endStreamRun(): void {
        this.isRunning = false;
        this.runEnded = null;
        this.completeRun = null;
        OnDeviceSpeech.removeSubscriptions(this.streamSubscriptions);
        this.streamSubscriptions = [];
    }

    private static removeSubscriptions(subscriptions: readonly SpeechSubscription[]): void {
        for (const subscription of subscriptions) {
            subscription.remove();
        }
    }

    private static getExceptionOf(payload: unknown): SpeechException {
        try {
            const failure = SpeechFailure.fromNative(payload);

            return new SpeechException(failure.message, failure.code);
        } catch {
            return new SpeechException('The native failure left the contract', SpeechErrorCode.EngineFailed);
        }
    }

    /** Subscribes to the two events that complete a run: end, or failure with its code. */
    private async subscribeRunCompletion(completeRun: (failure: SpeechException | null) => void): Promise<SpeechSubscription[]> {
        return Promise.all([
            this.nativeModule.subscribe(NativeOnDeviceSpeech.END_EVENT, () => completeRun(null)),
            this.nativeModule.subscribe(NativeOnDeviceSpeech.ERROR_EVENT, (payload) => {
                completeRun(OnDeviceSpeech.getExceptionOf(payload));
            }),
        ]);
    }
}
