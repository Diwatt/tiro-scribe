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
    private isTranscribing = false;

    public constructor(private readonly nativeModule: NativeOnDeviceSpeech = new NativeOnDeviceSpeech()) {}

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

    public async requestLanguageAssets(
        locale: string,
        engine: SpeechEngine = SpeechEngine.SpeechTranscriber,
    ): Promise<SpeechAssetStatus> {
        return SpeechAvailability.STATUS_SCHEMA.parse(await this.nativeModule.requestLanguageAssets(locale, engine));
    }

    /** Ends the current run: the pending transcribe resolves on the native end.
     * Does nothing when no run is in flight. */
    public async stop(): Promise<void> {
        return this.nativeModule.stop();
    }

    /** Runs one transcription from the first sample to the native end and
     * resolves there, so the awaited promise always means "this run is over".
     * A second call while one runs rejects with SESSION_BUSY; a native failure
     * rejects with a SpeechException carrying its code. */
    public async transcribe(
        filePath: string,
        locale: string,
        options: TranscriptionOptions = new TranscriptionOptions(),
    ): Promise<void> {
        if (this.isTranscribing) {
            throw new SpeechException('A transcription session is already running', SpeechErrorCode.SessionBusy);
        }
        this.isTranscribing = true;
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
            this.isTranscribing = false;
            OnDeviceSpeech.removeSubscriptions(subscriptions);
        }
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
