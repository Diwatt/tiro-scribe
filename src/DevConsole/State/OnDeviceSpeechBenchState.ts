import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DeviceStatus } from 'device-status';
import { File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import {
    OnDeviceSpeech,
    SpeechEngine,
    type SpeechStatement,
    type SpeechSubscription,
    TranscriptionOptions,
} from 'on-device-speech';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { OnDeviceSpeechRunMeasurement } from '../Value/OnDeviceSpeechRunMeasurement';

dayjs.extend(utc);

/**
 * OnDeviceSpeechBenchState - the J3.1 bench of the OS on-device STT
 * (docs/LIVE_PIPELINE.md § 5): checks the engine and the language pack,
 * installs the pack once outside airplane mode, then transcribes the device
 * fixture and exports the statements (text, word timings, confidences) with
 * the run facts - network state at both ends, thermal delta, wall-clock - for
 * the WER / silence / boundary comparisons against Whisper.
 */
export class OnDeviceSpeechBenchState {
    public static readonly DEFAULT_LOCALE = 'fr-FR';
    public static readonly DEFAULT_WAV_FILE_NAME = 'podcast_16k.wav';
    public static readonly METRICS_FILE_NAME = 'bench/on-device-speech-metrics.jsonl';
    public static readonly TRANSCRIPT_FILE_NAME = 'bench/on-device-speech-transcript.jsonl';

    public readonly availability = observable<string | null>(null);
    public readonly error = observable<string | null>(null);
    public readonly isDictationEngine = observable(false);
    public readonly isLoading = observable(false);
    public readonly isNativeFileFeed = observable(false);
    public readonly isPacedRealTime = observable(false);
    public readonly isRunning = observable(false);
    public readonly isSegmentedSession = observable(true);
    public readonly latestHypothesis = observable<string | null>(null);
    public readonly locale = observable(OnDeviceSpeechBenchState.DEFAULT_LOCALE);
    public readonly report = observable<string | null>(null);
    public readonly wavFileName = observable(OnDeviceSpeechBenchState.DEFAULT_WAV_FILE_NAME);

    public constructor(
        private readonly onDeviceSpeech: OnDeviceSpeech,
        private readonly deviceStatus: DeviceStatus,
        private readonly logger: AppLogger,
    ) {}

    /** The one-time online step: downloads the language pack of the locale. */
    public async installAssets(): Promise<void> {
        this.isLoading.set(true);
        this.error.set(null);
        try {
            const status = await this.onDeviceSpeech.requestLanguageAssets(this.locale.get().trim(), this.getEngine());
            this.report.set(`Language pack: ${status}`);
            await this.refreshAvailability();
        } catch (error: unknown) {
            this.failWith('install', error);
            throw error;
        } finally {
            this.isLoading.set(false);
        }
    }

    public async refreshAvailability(): Promise<void> {
        this.isLoading.set(true);
        this.error.set(null);
        try {
            const availability = await this.onDeviceSpeech.getAvailability(this.locale.get().trim(), this.getEngine());
            const languages = availability.installedLanguages.join(', ') || 'none';
            const supported = availability.supportedLanguages.join(', ') || 'none';
            this.availability.set(
                `${availability.status} · on-device ${availability.isOnDeviceAvailable ? 'yes' : 'no'} · installed: ${languages} · supported: ${supported}`,
            );
        } catch (error: unknown) {
            this.failWith('availability', error);
            throw error;
        } finally {
            this.isLoading.set(false);
        }
    }

    /** One transcription run over the fixture, from the first sample to the
     * end event; the metrics and the statement transcript land on device. */
    public async run(): Promise<void> {
        this.error.set(null);
        this.report.set(null);
        this.latestHypothesis.set(null);
        this.isLoading.set(true);
        this.isRunning.set(true);
        const subscriptions: SpeechSubscription[] = [];
        try {
            const wavFileName = this.wavFileName.get().trim();
            const posixPath = OnDeviceSpeechBenchState.getDocumentsPath(wavFileName);
            OnDeviceSpeechBenchState.assertFixtureExists(posixPath, wavFileName);
            const locale = this.locale.get().trim();
            const availability = await this.onDeviceSpeech.getAvailability(locale, this.getEngine());
            if (!availability.hasLocaleInstalled(locale)) {
                throw new BenchmarkException(
                    `The ${locale} language pack is not installed: install it online before the offline run`,
                    'ASSET_NOT_INSTALLED',
                );
            }
            const networkBefore = await Network.getNetworkStateAsync();
            const thermalBefore = await this.deviceStatus.getSnapshot();
            const statements: SpeechStatement[] = [];
            subscriptions.push(
                await this.onDeviceSpeech.onStatement((statement) => {
                    statements.push(statement);
                }),
            );
            subscriptions.push(
                await this.onDeviceSpeech.onPartial((text) => {
                    this.latestHypothesis.set(text);
                }),
            );
            const startedAtMs = Date.now();
            await this.onDeviceSpeech.transcribe(posixPath, locale, this.getOptions());
            const wallMs = Date.now() - startedAtMs;
            const measurement = new OnDeviceSpeechRunMeasurement(
                locale,
                await Network.getNetworkStateAsync(),
                networkBefore,
                statements,
                await this.deviceStatus.getSnapshot(),
                thermalBefore,
                wallMs,
                wavFileName,
            );
            await this.writeMetrics(measurement);
            await this.writeTranscript(statements);
            this.report.set(OnDeviceSpeechBenchState.getSummaryOf(measurement));
        } catch (error: unknown) {
            this.failWith('run', error);
            throw error;
        } finally {
            this.isLoading.set(false);
            this.isRunning.set(false);
            for (const subscription of subscriptions) {
                subscription.remove();
            }
        }
    }

    public setDictationEngine(input: boolean): void {
        this.isDictationEngine.set(input);
    }

    public setLocale(input: string): void {
        this.locale.set(input);
    }

    public setNativeFileFeed(input: boolean): void {
        this.isNativeFileFeed.set(input);
    }

    public setPacedRealTime(input: boolean): void {
        this.isPacedRealTime.set(input);
    }

    public setSegmentedSession(input: boolean): void {
        this.isSegmentedSession.set(input);
    }

    public setWavFileName(input: string): void {
        this.wavFileName.set(input);
    }

    public async stop(): Promise<void> {
        await this.onDeviceSpeech.stop();
    }

    private failWith(context: string, error: unknown): void {
        const message = error instanceof Error ? error.message : String(error);
        this.error.set(message);
        this.logger.error(`[OnDeviceSpeechBenchState] ${context} failed`, { message });
    }

    private getEngine(): SpeechEngine {
        return this.isDictationEngine.get() ? SpeechEngine.DictationTranscriber : SpeechEngine.SpeechTranscriber;
    }

    private getOptions(): TranscriptionOptions {
        return new TranscriptionOptions(
            this.getEngine(),
            this.isPacedRealTime.get(),
            this.isSegmentedSession.get(),
            this.isNativeFileFeed.get(),
        );
    }

    private async writeMetrics(measurement: OnDeviceSpeechRunMeasurement): Promise<void> {
        const writer = new BenchMetricsWriter(
            OnDeviceSpeechBenchState.getMetricsRunNameOf(dayjs.utc()),
            OnDeviceSpeechBenchState.getDocumentsPath(OnDeviceSpeechBenchState.METRICS_FILE_NAME),
        );
        const labels = {
            engine: this.isDictationEngine.get() ? SpeechEngine.DictationTranscriber : SpeechEngine.SpeechTranscriber,
            fixture: measurement.wavFileName,
            locale: measurement.locale,
        };
        const nbWords = measurement.statements.reduce((total, statement) => total + statement.words.length, 0);
        writer.record('nb_statements', measurement.statements.length, 'count', labels);
        writer.record('nb_words', nbWords, 'count', labels);
        writer.record('wall_ms', measurement.wallMs, 'ms', labels);
        writer.record('thermal_before', measurement.thermalBefore.level, 'level', labels);
        writer.record('thermal_after', measurement.thermalAfter.level, 'level', labels);
        writer.record('network_connected_before', measurement.networkBefore.isConnected ? 1 : 0, 'flag', labels);
        writer.record('network_connected_after', measurement.networkAfter.isConnected ? 1 : 0, 'flag', labels);
        writer.record(
            'network_reachable_before',
            measurement.networkBefore.isInternetReachable ? 1 : 0,
            'flag',
            labels,
        );
        writer.record('network_reachable_after', measurement.networkAfter.isInternetReachable ? 1 : 0, 'flag', labels);
        const summary = await writer.flush();
        this.logger.info('[OnDeviceSpeechBenchState] metrics written', { summary });
    }

    private async writeTranscript(statements: readonly SpeechStatement[]): Promise<void> {
        const lines = statements.map((statement) =>
            JSON.stringify({
                text: statement.text,
                startMs: statement.startMs,
                endMs: statement.endMs,
                words: statement.words.map((word) => ({
                    text: word.text,
                    startMs: word.startMs,
                    endMs: word.endMs,
                    confidence: word.confidence,
                })),
            }),
        );
        const file = new File(
            `file://${OnDeviceSpeechBenchState.getDocumentsPath(OnDeviceSpeechBenchState.TRANSCRIPT_FILE_NAME)}`,
        );
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        await file.write(lines.length > 0 ? `${lines.join('\n')}\n` : '');
    }

    private static assertFixtureExists(posixPath: string, wavFileName: string): void {
        const fixture = new File(`file://${posixPath}`);
        if (!fixture.exists) {
            throw new BenchmarkException(
                `The fixture ${wavFileName} is not on the device Documents - push it first`,
                'FIXTURE_NOT_FOUND',
            );
        }
    }

    private static getDocumentsPath(relativePath: string): string {
        return `${Paths.document.uri.replace('file://', '')}${relativePath}`;
    }

    private static getSummaryOf(measurement: OnDeviceSpeechRunMeasurement): string {
        const nbWords = measurement.statements.reduce((total, statement) => total + statement.words.length, 0);

        return (
            `${measurement.statements.length} statements · ${nbWords} words · ${measurement.wallMs} ms · ` +
            `thermal ${measurement.thermalBefore.level}→${measurement.thermalAfter.level}`
        );
    }

    private static getMetricsRunNameOf(moment: dayjs.Dayjs): string {
        return `on-device-speech-${moment.format('YYYYMMDD-HHmmss')}`;
    }
}

Container.register(
    OnDeviceSpeechBenchState,
    () => new OnDeviceSpeechBenchState(new OnDeviceSpeech(), new DeviceStatus(), Container.get(AppLogger)),
);
