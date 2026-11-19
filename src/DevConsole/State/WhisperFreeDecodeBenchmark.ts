import { observable } from '@legendapp/state';
import { z } from 'zod';
import { File, Paths } from 'expo-file-system';
import { AudioFormat } from '@/Core/AudioFormat';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { AsrTranscribeOptions, WhisperEngine } from '@/InferenceModel/Asr';
import { BenchDecryptProbe, BenchDecryptProbeResult } from '../Benchmark/BenchDecryptProbe';
import { BenchMetrics } from '../Benchmark/BenchMetrics';
import { WhisperBenchEngineFactory } from '../Benchmark/WhisperBenchEngineFactory';
import { WhisperFreeDecodeResult } from '../Data/WhisperFreeDecodeResult';
import { WhisperFreeDecodeSnapshot } from '../Data/WhisperFreeDecodeSnapshot';
import { WhisperFreeDecodeWindowResult } from '../Data/WhisperFreeDecodeWindowResult';
import { FixtureException } from '../Fixture/FixtureException';
import { AudioSegmentExtractor } from '../Ingest/AudioSegmentExtractor';

/**
 * WhisperFreeDecodeBenchmark – Device bench T1, free decode: runs the 27 v3
 * podcast windows through the production WhisperEngine (timestamps prompt,
 * production guards and loop cut) on the real RNE runtime, one fresh process
 * expected (relaunch the app first). Per window, in execution order: the
 * transcript, the counters, the encode/decode/wall split and the RTF over the
 * real audio duration. The run archive (free_decode_v3_results.json) is
 * written next to the windows for the scorer; peak RSS and thread count are
 * NOT collected here — they come from adb (`/proc/<pid>/status` VmHWM +
 * Threads) at the end of the run. Each run also measures the decrypt probe
 * over the same audio (encryption + sequential read) and emits the
 * bench-metrics-v1 `metrics.jsonl` under `Documents/bench/<run-id>/`.
 */
export class WhisperFreeDecodeBenchmark {
    private static readonly DEFAULT_ENCODER_FILE = 'turbo_encode_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_STATE_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_WINDOW_DIRECTORY = 'podcast_windows_v3';
    private static readonly RESULTS_FILE = 'free_decode_v3_results.json';
    private static readonly LANGUAGE = 'fr';
    private static readonly WINDOW_MANIFEST_SCHEMA = z.object({ window: z.number() }).array();

    public readonly state$ = observable(new WhisperFreeDecodeSnapshot());

    public constructor(
        private readonly logger: AppLogger = Container.get(AppLogger),
        private readonly segmentExtractor: AudioSegmentExtractor = Container.get(AudioSegmentExtractor),
        private readonly engineFactory: WhisperBenchEngineFactory = Container.get(WhisperBenchEngineFactory),
    ) {}

    public get isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public get snapshot(): WhisperFreeDecodeSnapshot {
        return new WhisperFreeDecodeSnapshot(
            this.state$.isLoading.get(),
            this.state$.status.get(),
            this.state$.result.get(),
            this.state$.error.get(),
        );
    }

    public async runFromDefaults(): Promise<void> {
        const documents = Paths.document.uri.replace('file://', '');
        await this.run(
            `${documents}${WhisperFreeDecodeBenchmark.DEFAULT_ENCODER_FILE}`,
            `${documents}${WhisperFreeDecodeBenchmark.DEFAULT_STATE_FILE}`,
            `${documents}${WhisperFreeDecodeBenchmark.DEFAULT_WINDOW_DIRECTORY}`,
        );
    }

    public async run(encoderPath: string, statePath: string, windowDirectory: string): Promise<void> {
        this.state$.set({ ...new WhisperFreeDecodeSnapshot(), isLoading: true, status: 'reading window manifest' });

        let engine: WhisperEngine | null = null;
        try {
            const windowNumbers = await this.readWindowNumbers(windowDirectory);
            this.state$.status.set('reading wav files');
            const waveforms = await this.readWaveforms(windowNumbers, windowDirectory);

            this.state$.status.set('decrypt probe');
            const decryptProbe = await BenchDecryptProbe.run(windowNumbers, waveforms);

            this.state$.status.set('loading whisper engine');
            const loadStartedAtMs = Date.now();
            engine = await this.engineFactory.create(encoderPath, statePath);
            await engine.initialize();
            const loadLatencyMs = Date.now() - loadStartedAtMs;
            const identity = engine.getProfile().identity;

            const runId = WhisperFreeDecodeBenchmark.getRunId();
            const documentsRoot = Paths.document.uri.replace('file://', '');
            BenchMetrics.begin(runId, `${documentsRoot}bench/${runId}/metrics.jsonl`);

            const windowResults: WhisperFreeDecodeWindowResult[] = [];
            let audioDurationMs = 0;
            let totalWallMs = 0;
            for (const [index, window] of windowNumbers.entries()) {
                this.state$.status.set(`transcribing window ${index + 1}/${windowNumbers.length}`);
                const waveform = this.requireWaveform(waveforms, window);
                const startedAtMs = Date.now();
                const transcription = await engine.transcribe(
                    waveform,
                    new AsrTranscribeOptions(WhisperFreeDecodeBenchmark.LANGUAGE),
                );
                const wallMs = Date.now() - startedAtMs;
                const audioMs = AudioFormat.getDurationMsOf(waveform.length);
                audioDurationMs += audioMs;
                totalWallMs += wallMs;
                windowResults.push(
                    new WhisperFreeDecodeWindowResult(
                        window,
                        audioMs,
                        WhisperFreeDecodeBenchmark.getTextOf(transcription.segments),
                        transcription.segments,
                        transcription.report.nbGeneratedTokens,
                        transcription.report.nbDecodeSteps,
                        transcription.report.isTruncated,
                        transcription.report.nbLoopBreaks,
                        transcription.report.loopBreakMs,
                        transcription.report.encodeMs,
                        transcription.report.decodeMs,
                        wallMs,
                        audioMs > 0 ? wallMs / audioMs : 0,
                        transcription.tokenIds,
                    ),
                );
                BenchMetrics.add('window_encode_ms', transcription.report.encodeMs, 'ms', { window });
                BenchMetrics.add('window_decode_ms', transcription.report.decodeMs, 'ms', { window });
                BenchMetrics.add('window_wall_ms', wallMs, 'ms', { window });
                BenchMetrics.add('window_audio_ms', audioMs, 'ms', { window });
                BenchMetrics.add('window_rtf', audioMs > 0 ? wallMs / audioMs : 0, 'ratio', { window });
                BenchMetrics.add('window_nb_tokens', transcription.report.nbGeneratedTokens, 'count', { window });
                BenchMetrics.add('window_nb_steps', transcription.report.nbDecodeSteps, 'count', { window });
                BenchMetrics.add('window_nb_loop_breaks', transcription.report.nbLoopBreaks, 'count', { window });
                this.state$.result.set(
                    WhisperFreeDecodeBenchmark.buildResult(
                        identity.name,
                        identity.version,
                        encoderPath,
                        statePath,
                        loadLatencyMs,
                        audioDurationMs,
                        totalWallMs,
                        windowResults,
                        decryptProbe,
                    ),
                );
            }

            this.state$.status.set('persisting bench metrics');
            BenchMetrics.add('run_nb_windows', windowResults.length, 'count', {});
            BenchMetrics.add('run_load_ms', loadLatencyMs, 'ms', {});
            BenchMetrics.add('run_rtf', this.state$.result.get()?.rtf ?? 0, 'ratio', {});
            BenchMetrics.add('probe_decrypt_ms', decryptProbe.decryptMs, 'ms', {});
            BenchMetrics.add('probe_encrypt_ms', decryptProbe.encryptMs, 'ms', {});
            BenchMetrics.add('probe_audio_ms', decryptProbe.audioMs, 'ms', {});
            const metricsSummary = await BenchMetrics.flush();
            BenchMetrics.end();
            this.logger.debug('[WhisperFreeDecodeBenchmark] bench metrics flushed', { metricsSummary });

            this.state$.status.set('persisting run archive');
            await this.persistRunArchive(windowDirectory);

            this.state$.status.set('done');
            this.logger.debug('[WhisperFreeDecodeBenchmark] done', {
                nbWindows: windowResults.length,
                rtf: this.state$.result.get()?.rtf,
                nbLoopBreaks: this.state$.result.get()?.nbLoopBreaks,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.state$.status.set('failed');
            this.logger.error('[WhisperFreeDecodeBenchmark] failed', { message });
        } finally {
            engine?.dispose();
            this.state$.isLoading.set(false);
        }
    }

    public dismissError(): void {
        this.state$.error.set(null);
    }

    private static getTextOf(segments: readonly { text: string }[]): string {
        return segments
            .map((segment) => segment.text.trim())
            .filter(Boolean)
            .join(' ');
    }

    private static buildResult(
        identityName: string,
        identityVersion: string,
        encoderPath: string,
        statePath: string,
        loadLatencyMs: number,
        audioDurationMs: number,
        wallMs: number,
        windows: readonly WhisperFreeDecodeWindowResult[],
        decryptProbe: BenchDecryptProbeResult,
    ): WhisperFreeDecodeResult {
        const nbLoopBreaks = windows.reduce((total, window) => total + window.nbLoopBreaks, 0);

        return new WhisperFreeDecodeResult(
            identityName,
            identityVersion,
            WhisperFreeDecodeBenchmark.fileName(encoderPath),
            WhisperFreeDecodeBenchmark.fileName(statePath),
            WhisperFreeDecodeBenchmark.LANGUAGE,
            loadLatencyMs,
            audioDurationMs,
            wallMs,
            audioDurationMs > 0 ? wallMs / audioDurationMs : 0,
            nbLoopBreaks,
            [...windows],
            decryptProbe,
        );
    }

    private static fileName(path: string): string {
        return path.split('/').pop() ?? path;
    }

    private static getRunId(): string {
        const now = new Date();
        const pad = (value: number): string => String(value).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}T${pad(now.getHours())}${pad(now.getMinutes())}`;

        return `free-decode-${stamp}`;
    }

    private async readWindowNumbers(windowDirectory: string): Promise<number[]> {
        const raw = await new File(`file://${windowDirectory}/windows.json`).text();
        const manifest = WhisperFreeDecodeBenchmark.WINDOW_MANIFEST_SCHEMA.parse(JSON.parse(raw));
        const windowNumbers = manifest.map((record) => record.window).sort((first, second) => first - second);
        if (windowNumbers.length === 0) {
            throw new FixtureException('Window manifest declares no window', 'FIXTURE_EMPTY');
        }

        return windowNumbers;
    }

    private async readWaveforms(
        windowNumbers: readonly number[],
        windowDirectory: string,
    ): Promise<Map<number, Float32Array>> {
        const waveforms = new Map<number, Float32Array>();
        for (const window of windowNumbers) {
            const path = `${windowDirectory}/window_${String(window).padStart(2, '0')}.wav`;
            waveforms.set(window, await this.segmentExtractor.readFullPcm(path));
        }

        return waveforms;
    }

    private requireWaveform(waveforms: ReadonlyMap<number, Float32Array>, window: number): Float32Array {
        const waveform = waveforms.get(window);
        if (waveform == null) {
            throw new FixtureException(`No decoded waveform for window ${window}`, 'FIXTURE_MISSING_WINDOW');
        }

        return waveform;
    }

    /** Persists the full result (per-window stats in execution order) as JSON
     * next to the windows — the run archive for the scorer. */
    private async persistRunArchive(windowDirectory: string): Promise<void> {
        const result = this.state$.result.get();
        if (result == null) {
            throw new FixtureException('No bench result to persist', 'FIXTURE_EMPTY');
        }
        const archiveFile = new File(`file://${windowDirectory}/${WhisperFreeDecodeBenchmark.RESULTS_FILE}`);
        await archiveFile.write(JSON.stringify(result));
        this.logger.debug('[WhisperFreeDecodeBenchmark] run archive persisted', { archivePath: archiveFile.uri });
    }
}

Container.register(
    WhisperFreeDecodeBenchmark,
    () =>
        new WhisperFreeDecodeBenchmark(
            Container.get(AppLogger),
            Container.get(AudioSegmentExtractor),
            Container.get(WhisperBenchEngineFactory),
        ),
);
