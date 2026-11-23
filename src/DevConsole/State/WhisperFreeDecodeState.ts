import { observable } from '@legendapp/state';
import { File, Paths } from 'expo-file-system';
import { z } from 'zod';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { AsrTranscriptionOptions, type WhisperEngine } from '@/InferenceModel/Asr';
import { DocumentsWhisperEngineFactory } from '../Benchmark/DocumentsWhisperEngineFactory';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { EncryptionRoundTripTimer } from '../Benchmark/EncryptionRoundTripTimer';
import type { EncryptionRoundTripTiming } from '../Data/EncryptionRoundTripTiming';
import { WhisperFreeDecodeResult } from '../Data/WhisperFreeDecodeResult';
import { WhisperFreeDecodeSnapshot } from '../Data/WhisperFreeDecodeSnapshot';
import { WhisperFreeDecodeWindowResult } from '../Data/WhisperFreeDecodeWindowResult';
import { FixtureException } from '../Exception/FixtureException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';

/**
 * ViewModel of the Whisper free-decode benchmark card: transcribes the 27 v3 podcast windows with the production
 * WhisperEngine and records per-window timings. Writes `free_decode_v3_results.json` next to the windows (input of
 * tools/bench/score_free_decode_v3.py) and `Documents/bench/<run-id>/metrics.jsonl`. Peak RSS and thread count
 * come from adb after the run. Relaunch the app first for a fresh process.
 */
export class WhisperFreeDecodeState {
    private static readonly DEFAULT_ENCODER_FILE = 'turbo_encode_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_STATE_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_WINDOW_DIRECTORY = 'podcast_windows_v3';
    private static readonly RESULTS_FILE = 'free_decode_v3_results.json';
    private static readonly LANGUAGE_TAG = 'fr';
    private static readonly WINDOW_MANIFEST_SCHEMA = z.object({ window: z.number() }).array();

    public readonly state$ = observable(new WhisperFreeDecodeSnapshot());

    public constructor(
        private readonly logger: AppLogger,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly engineFactory: DocumentsWhisperEngineFactory,
        private readonly encryptionRoundTripTimer: EncryptionRoundTripTimer,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public async runWithDefaultFiles(): Promise<void> {
        const documentsPath = WhisperFreeDecodeState.getDocumentsPath();
        await this.run(
            `${documentsPath}${WhisperFreeDecodeState.DEFAULT_ENCODER_FILE}`,
            `${documentsPath}${WhisperFreeDecodeState.DEFAULT_STATE_FILE}`,
            `${documentsPath}${WhisperFreeDecodeState.DEFAULT_WINDOW_DIRECTORY}`,
        );
    }

    /** Errors land in the state; they are not rethrown. */
    public async run(encoderPath: string, statePath: string, windowDirectory: string): Promise<void> {
        this.state$.set(new WhisperFreeDecodeSnapshot(true, 'reading window manifest'));

        let engine: WhisperEngine | null = null;
        try {
            const windowNumbers = await this.readWindowNumbers(windowDirectory);
            this.state$.status.set('reading wav files');
            const waveforms = await this.decodeWindows(windowNumbers, windowDirectory);

            this.state$.status.set('timing encryption round trip');
            const encryptionRoundTrip = await this.encryptionRoundTripTimer.measure(waveforms);

            this.state$.status.set('loading whisper engine');
            const loadStartedAtMs = Date.now();
            engine = await this.engineFactory.create(encoderPath, statePath);
            await engine.initialize();
            const loadMs = Date.now() - loadStartedAtMs;
            const identity = engine.getProfile().identity;

            const runId = WhisperFreeDecodeState.createRunId();
            const metricsWriter = new BenchMetricsWriter(
                runId,
                `${WhisperFreeDecodeState.getDocumentsPath()}bench/${runId}/metrics.jsonl`,
            );

            const windowResults: WhisperFreeDecodeWindowResult[] = [];
            for (const [index, windowNumber] of windowNumbers.entries()) {
                this.state$.status.set(`transcribing window ${index + 1}/${windowNumbers.length}`);
                const windowResult = await this.transcribeWindow(engine, windowNumber, waveforms[index]);
                windowResults.push(windowResult);
                WhisperFreeDecodeState.recordWindowMetrics(metricsWriter, windowResult);
                this.state$.result.set(
                    WhisperFreeDecodeResult.create(
                        identity.name,
                        identity.version,
                        WhisperFreeDecodeState.getFileName(encoderPath),
                        WhisperFreeDecodeState.getFileName(statePath),
                        WhisperFreeDecodeState.LANGUAGE_TAG,
                        loadMs,
                        windowResults,
                        encryptionRoundTrip,
                    ),
                );
            }

            this.state$.status.set('writing bench metrics');
            const result = this.requireResult();
            WhisperFreeDecodeState.recordRunMetrics(metricsWriter, result, encryptionRoundTrip);
            this.logger.debug('[WhisperFreeDecodeState] bench metrics written', {
                metricsSummary: await metricsWriter.flush(),
            });

            this.state$.status.set('writing run archive');
            await this.writeRunArchive(windowDirectory, result);

            this.state$.status.set('done');
            this.logger.debug('[WhisperFreeDecodeState] done', {
                nbWindows: windowResults.length,
                realTimeFactor: result.realTimeFactor,
                nbLoopBreaks: result.nbLoopBreaks,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.assign({ error: message, status: 'failed' });
            this.logger.error('[WhisperFreeDecodeState] failed', { message });
        } finally {
            engine?.dispose();
            this.state$.isLoading.set(false);
        }
    }

    private async transcribeWindow(
        engine: WhisperEngine,
        windowNumber: number,
        waveform: Float32Array,
    ): Promise<WhisperFreeDecodeWindowResult> {
        const startedAtMs = Date.now();
        const transcription = await engine.transcribe(
            waveform,
            new AsrTranscriptionOptions(WhisperFreeDecodeState.LANGUAGE_TAG),
        );

        return WhisperFreeDecodeWindowResult.fromTranscription(
            windowNumber,
            AudioFormat.getDurationMsOf(waveform.length),
            Date.now() - startedAtMs,
            transcription,
        );
    }

    /** @throws {FixtureException} When the manifest lists no window. */
    private async readWindowNumbers(windowDirectory: string): Promise<number[]> {
        const json = await new File(`file://${windowDirectory}/windows.json`).text();
        const manifest = WhisperFreeDecodeState.WINDOW_MANIFEST_SCHEMA.parse(JSON.parse(json));
        const windowNumbers = manifest.map((entry) => entry.window).sort((left, right) => left - right);
        if (windowNumbers.length === 0) {
            throw new FixtureException('Window manifest declares no window', 'FIXTURE_EMPTY');
        }

        return windowNumbers;
    }

    /** Decodes `window_NN.wav` for each window number, in the same order. */
    private async decodeWindows(windowNumbers: readonly number[], windowDirectory: string): Promise<Float32Array[]> {
        const waveforms: Float32Array[] = [];
        for (const windowNumber of windowNumbers) {
            const fileName = `window_${String(windowNumber).padStart(2, '0')}.wav`;
            waveforms.push(await this.audioFileDecoder.decodeFile(`${windowDirectory}/${fileName}`));
        }

        return waveforms;
    }

    private async writeRunArchive(windowDirectory: string, result: WhisperFreeDecodeResult): Promise<void> {
        const archiveFile = new File(`file://${windowDirectory}/${WhisperFreeDecodeState.RESULTS_FILE}`);
        await archiveFile.write(JSON.stringify(result));
        this.logger.debug('[WhisperFreeDecodeState] run archive written', { archivePath: archiveFile.uri });
    }

    /** @throws {FixtureException} When no window was transcribed. */
    private requireResult(): WhisperFreeDecodeResult {
        const result = this.state$.result.get();
        if (result == null) {
            throw new FixtureException('No benchmark result to write', 'FIXTURE_EMPTY');
        }

        return result;
    }

    private static recordWindowMetrics(metricsWriter: BenchMetricsWriter, window: WhisperFreeDecodeWindowResult): void {
        const labels = { window: window.windowNumber };
        metricsWriter.record('window_encode_ms', window.encodeMs, 'ms', labels);
        metricsWriter.record('window_decode_ms', window.decodeMs, 'ms', labels);
        metricsWriter.record('window_wall_ms', window.wallMs, 'ms', labels);
        metricsWriter.record('window_audio_ms', window.audioDurationMs, 'ms', labels);
        metricsWriter.record('window_rtf', window.realTimeFactor, 'ratio', labels);
        metricsWriter.record('window_nb_tokens', window.nbGeneratedTokens, 'count', labels);
        metricsWriter.record('window_nb_steps', window.nbDecodeSteps, 'count', labels);
        metricsWriter.record('window_nb_loop_breaks', window.nbLoopBreaks, 'count', labels);
    }

    private static recordRunMetrics(
        metricsWriter: BenchMetricsWriter,
        result: WhisperFreeDecodeResult,
        encryptionRoundTrip: EncryptionRoundTripTiming,
    ): void {
        metricsWriter.record('run_nb_windows', result.windows.length, 'count', {});
        metricsWriter.record('run_load_ms', result.loadMs, 'ms', {});
        metricsWriter.record('run_rtf', result.realTimeFactor, 'ratio', {});
        metricsWriter.record('probe_decrypt_ms', encryptionRoundTrip.decryptMs, 'ms', {});
        metricsWriter.record('probe_encrypt_ms', encryptionRoundTrip.encryptMs, 'ms', {});
        metricsWriter.record('probe_audio_ms', encryptionRoundTrip.audioDurationMs, 'ms', {});
    }

    /** `free-decode-YYYYMMDDTHHmm`, local time. */
    private static createRunId(): string {
        const now = new Date();
        const pad = (value: number): string => String(value).padStart(2, '0');
        const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;

        return `free-decode-${date}T${pad(now.getHours())}${pad(now.getMinutes())}`;
    }

    private static getFileName(path: string): string {
        return path.split('/').pop() ?? path;
    }

    private static getDocumentsPath(): string {
        return Paths.document.uri.replace('file://', '');
    }
}

Container.register(
    WhisperFreeDecodeState,
    () =>
        new WhisperFreeDecodeState(
            Container.get(AppLogger),
            Container.get(AudioFileDecoder),
            Container.get(DocumentsWhisperEngineFactory),
            Container.get(EncryptionRoundTripTimer),
        ),
);
