import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DeviceStatus } from 'device-status';
import { File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import { OnDeviceSpeech, SpeechEngine, type SpeechStatement, TranscriptionOptions } from 'on-device-speech';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { PcmSampleConverter } from '@/Math';
import type { Clock } from '@/Pipeline';
import { SystemClock } from '@/Pipeline';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { OnDeviceSpeechRunMeasurement } from '../Value/OnDeviceSpeechRunMeasurement';

dayjs.extend(utc);

/**
 * OnDeviceSpeechStreamBenchState - the B1 bench of the streaming STT path
 * (docs/LIVE_PIPELINE.md § 5): it feeds the fixture chunk by chunk, as the live
 * capture will. The gap run injects one second of silence every ten seconds,
 * and the word timestamps after a gap must stay on the session timeline.
 */
export class OnDeviceSpeechStreamBenchState {
    public static readonly CHUNK_MS = 250;
    public static readonly DEFAULT_LOCALE = 'fr-FR';
    public static readonly DEFAULT_WAV_FILE_NAME = 'podcast_16k.wav';
    public static readonly GAP_EVERY_MS = 10_000;
    public static readonly GAP_MS = 1_000;
    public static readonly METRICS_FILE_NAME = 'bench/on-device-speech-stream-metrics.jsonl';
    public static readonly SAMPLE_RATE_HZ = 16_000;
    public static readonly TRANSCRIPT_FILE_NAME = 'bench/on-device-speech-stream-transcript.jsonl';

    public readonly error = observable<string | null>(null);
    public readonly isRunning = observable(false);
    public readonly locale = observable(OnDeviceSpeechStreamBenchState.DEFAULT_LOCALE);
    public readonly report = observable<string | null>(null);
    public readonly runName = observable<string | null>(null);
    public readonly wavFileName = observable(OnDeviceSpeechStreamBenchState.DEFAULT_WAV_FILE_NAME);

    public constructor(
        private readonly clock: Clock,
        private readonly speech: OnDeviceSpeech,
        private readonly decoder: AudioFileDecoder,
        private readonly deviceStatus: DeviceStatus,
        private readonly logger: AppLogger,
    ) {}

    /** The continuous run: every chunk follows the previous one. */
    public async runContinuous(): Promise<void> {
        await this.runStream(false);
    }

    /** The gap run: one second of injected silence every ten seconds. */
    public async runWithGaps(): Promise<void> {
        await this.runStream(true);
    }

    public setLocale(input: string): void {
        this.locale.set(input);
    }

    public setWavFileName(input: string): void {
        this.wavFileName.set(input);
    }

    public async stop(): Promise<void> {
        await this.speech.stop();
    }

    /** Feeds the chunks at the capture pace: the engine is a live recognizer, and
     * a burst it cannot absorb never reaches the end of the stream. */
    private async feed(samples: Int16Array, withGaps: boolean): Promise<number> {
        const chunkSamples = (OnDeviceSpeechStreamBenchState.SAMPLE_RATE_HZ * OnDeviceSpeechStreamBenchState.CHUNK_MS) / 1000;
        const gapEverySamples = (OnDeviceSpeechStreamBenchState.SAMPLE_RATE_HZ * OnDeviceSpeechStreamBenchState.GAP_EVERY_MS) / 1000;
        const gapSamples = (OnDeviceSpeechStreamBenchState.SAMPLE_RATE_HZ * OnDeviceSpeechStreamBenchState.GAP_MS) / 1000;
        const startedAtMs = Date.now();
        let pushedMs = 0;
        let sinceGapSamples = 0;
        for (let start = 0; start < samples.length; start += chunkSamples) {
            const chunk = samples.subarray(start, Math.min(start + chunkSamples, samples.length));
            await this.speech.pushPcm(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
            pushedMs += (chunk.length / OnDeviceSpeechStreamBenchState.SAMPLE_RATE_HZ) * 1000;
            sinceGapSamples += chunk.length;
            if (withGaps && sinceGapSamples >= gapEverySamples) {
                await this.speech.pushSilenceSamples(gapSamples);
                pushedMs += OnDeviceSpeechStreamBenchState.GAP_MS;
                sinceGapSamples = 0;
            }
            await this.waitForPace(pushedMs, startedAtMs);
        }

        return pushedMs;
    }

    /** Waits until the pushed audio clock catches up with the wall clock, so the
     * bench feeds exactly what the live capture would. */
    private async waitForPace(pushedMs: number, startedAtMs: number): Promise<void> {
        const waitMs = Math.round(pushedMs - (Date.now() - startedAtMs));
        if (waitMs > 0) {
            await this.clock.sleep(waitMs);
        }
    }

    private async runStream(withGaps: boolean): Promise<void> {
        this.error.set(null);
        this.report.set(null);
        this.isRunning.set(true);
        this.runName.set(withGaps ? 'gaps' : 'continuous');
        try {
            const wavFileName = this.wavFileName.get().trim();
            const posixPath = OnDeviceSpeechStreamBenchState.getDocumentsPath(wavFileName);
            OnDeviceSpeechStreamBenchState.assertFixtureExists(posixPath, wavFileName);
            const locale = this.locale.get().trim();
            const availability = await this.speech.getAvailability(locale, SpeechEngine.SpeechTranscriber);
            if (!availability.hasLocaleInstalled(locale)) {
                throw new BenchmarkException(
                    `The ${locale} language pack is not installed: install it online before the offline run`,
                    'ASSET_NOT_INSTALLED',
                );
            }
            const samples = Container.get(PcmSampleConverter).float32ToInt16(await this.decoder.decodeFile(posixPath));
            const networkBefore = await Network.getNetworkStateAsync();
            const thermalBefore = await this.deviceStatus.getSnapshot();
            const statements: SpeechStatement[] = [];
            const subscription = await this.speech.onStatement((statement) => {
                statements.push(statement);
            });
            try {
                const startedAtMs = Date.now();
                await this.speech.startStream(locale, new TranscriptionOptions(SpeechEngine.SpeechTranscriber, false, true, false));
                const pushedMs = await this.feed(samples, withGaps);
                await this.speech.finishStream();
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
                await this.writeMetrics(measurement, pushedMs, withGaps);
                await this.writeTranscript(statements);
                this.report.set(OnDeviceSpeechStreamBenchState.getSummaryOf(measurement, pushedMs, withGaps));
            } finally {
                subscription.remove();
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.error.set(message);
            this.logger.error('[OnDeviceSpeechStreamBenchState] run failed', { message });
            throw error;
        } finally {
            this.isRunning.set(false);
        }
    }

    private async writeMetrics(
        measurement: OnDeviceSpeechRunMeasurement,
        pushedMs: number,
        withGaps: boolean,
    ): Promise<void> {
        const writer = new BenchMetricsWriter(
            OnDeviceSpeechStreamBenchState.getMetricsRunNameOf(dayjs.utc()),
            OnDeviceSpeechStreamBenchState.getDocumentsPath(OnDeviceSpeechStreamBenchState.METRICS_FILE_NAME),
        );
        const labels = {
            engine: SpeechEngine.SpeechTranscriber,
            feed: 'stream',
            fixture: measurement.wavFileName,
            locale: measurement.locale,
            run: withGaps ? 'gaps' : 'continuous',
        };
        const nbWords = measurement.statements.reduce((total, statement) => total + statement.words.length, 0);
        const lastEndMs = measurement.statements.reduce((last, statement) => Math.max(last, statement.endMs), 0);
        writer.record('nb_statements', measurement.statements.length, 'count', labels);
        writer.record('nb_words', nbWords, 'count', labels);
        writer.record('wall_ms', measurement.wallMs, 'ms', labels);
        writer.record('pushed_ms', Math.round(pushedMs), 'ms', labels);
        writer.record('first_statement_start_ms', measurement.statements[0]?.startMs ?? 0, 'ms', labels);
        writer.record('last_statement_end_ms', lastEndMs, 'ms', labels);
        writer.record('tail_ms', Math.round(pushedMs - lastEndMs), 'ms', labels);
        writer.record('thermal_before', measurement.thermalBefore.level, 'level', labels);
        writer.record('thermal_after', measurement.thermalAfter.level, 'level', labels);
        writer.record('network_connected_before', measurement.networkBefore.isConnected ? 1 : 0, 'flag', labels);
        writer.record('network_connected_after', measurement.networkAfter.isConnected ? 1 : 0, 'flag', labels);
        const summary = await writer.flush();
        this.logger.info('[OnDeviceSpeechStreamBenchState] metrics written', { summary });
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
            `file://${OnDeviceSpeechStreamBenchState.getDocumentsPath(OnDeviceSpeechStreamBenchState.TRANSCRIPT_FILE_NAME)}`,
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

    private static getMetricsRunNameOf(moment: dayjs.Dayjs): string {
        return `on-device-speech-stream-${moment.format('YYYYMMDD-HHmmss')}`;
    }

    private static getSummaryOf(
        measurement: OnDeviceSpeechRunMeasurement,
        pushedMs: number,
        withGaps: boolean,
    ): string {
        const nbWords = measurement.statements.reduce((total, statement) => total + statement.words.length, 0);
        const lastEndMs = measurement.statements.reduce((last, statement) => Math.max(last, statement.endMs), 0);

        return (
            `${withGaps ? 'gaps' : 'continuous'} · ${measurement.statements.length} statements · ${nbWords} words · ` +
            `pushed ${Math.round(pushedMs)} ms · last end ${lastEndMs} ms · ${measurement.wallMs} ms wall`
        );
    }
}

Container.register(
    OnDeviceSpeechStreamBenchState,
    () =>
        new OnDeviceSpeechStreamBenchState(
            Container.get(SystemClock),
            new OnDeviceSpeech(),
            Container.get(AudioFileDecoder),
            new DeviceStatus(),
            Container.get(AppLogger),
        ),
);
