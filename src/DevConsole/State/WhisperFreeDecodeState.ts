import { observable } from '@legendapp/state';
import { File, Paths } from 'expo-file-system';
import { z } from 'zod';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { AsrTranscriptionRequest, type WhisperEngine } from '@/InferenceModel/Asr';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { DocumentsWhisperEngineFactory } from '../Benchmark/DocumentsWhisperEngineFactory';
import { EncryptionRoundTripTimer } from '../Benchmark/EncryptionRoundTripTimer';
import { FixtureException } from '../Exception/FixtureException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import type { EncryptionRoundTripTiming } from '../Value/EncryptionRoundTripTiming';
import { WhisperFreeDecodeLoad } from '../Value/WhisperFreeDecodeLoad';
import { WhisperFreeDecodeResult } from '../Value/WhisperFreeDecodeResult';
import { WhisperFreeDecodeSegmentResult } from '../Value/WhisperFreeDecodeSegmentResult';
import { WhisperFreeDecodeReading } from '../Value/WhisperFreeDecodeReading';
import { ErrorMessage } from '@/Exception';

/**
 * ViewModel of the Whisper free-decode benchmark card: transcribes the 27 v3 podcast segments with the production
 * WhisperEngine and records per-segment timings. Writes `free_decode_v3_results.json` next to the segments (input of
 * tools/bench/score_free_decode_v3.py) and `Documents/bench/<run-id>/metrics.jsonl`. Peak RSS and thread count
 * come from adb after the run. Relaunch the app first for a fresh process.
 */
export class WhisperFreeDecodeState {
    private static readonly DEFAULT_ENCODER_FILE = 'turbo_encode_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_STATE_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_FIXTURE_DIRECTORY = 'podcast_windows_v3';
    private static readonly RESULTS_FILE = 'free_decode_v3_results.json';
    private static readonly LANGUAGE_TAG = 'fr';
    private static readonly WINDOW_MANIFEST_SCHEMA = z.object({ segment: z.number() }).array();

    public readonly state$ = observable(new WhisperFreeDecodeReading());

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
            `${documentsPath}${WhisperFreeDecodeState.DEFAULT_FIXTURE_DIRECTORY}`,
        );
    }

    /** Errors land in the state; they are not rethrown. */
    public async run(encoderPath: string, statePath: string, fixtureDirectory: string): Promise<void> {
        this.state$.set(new WhisperFreeDecodeReading(true, 'reading segment manifest'));

        let engine: WhisperEngine | null = null;
        try {
            const segmentNumbers = await this.readSegmentNumbers(fixtureDirectory);
            this.state$.status.set('reading wav files');
            const waveforms = await this.decodeSegments(segmentNumbers, fixtureDirectory);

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

            const segmentResults: WhisperFreeDecodeSegmentResult[] = [];
            const load = new WhisperFreeDecodeLoad(
                identity.name,
                identity.version,
                WhisperFreeDecodeState.getFileName(encoderPath),
                WhisperFreeDecodeState.getFileName(statePath),
                WhisperFreeDecodeState.LANGUAGE_TAG,
                loadMs,
            );
            for (const [index, segmentNumber] of segmentNumbers.entries()) {
                this.state$.status.set(`transcribing segment ${index + 1}/${segmentNumbers.length}`);
                const segmentResult = await this.transcribeSegment(engine, segmentNumber, waveforms[index]);
                segmentResults.push(segmentResult);
                WhisperFreeDecodeState.recordSegmentMetrics(metricsWriter, segmentResult);
                this.state$.result.set(
                    WhisperFreeDecodeResult.create(load, segmentResults, encryptionRoundTrip),
                );
            }

            this.state$.status.set('writing bench metrics');
            const result = this.requireResult();
            WhisperFreeDecodeState.recordRunMetrics(metricsWriter, result, encryptionRoundTrip);
            this.logger.debug('[WhisperFreeDecodeState] bench metrics written', {
                metricsSummary: await metricsWriter.flush(),
            });

            this.state$.status.set('writing run archive');
            await this.writeRunArchive(fixtureDirectory, result);

            this.state$.status.set('done');
            this.logger.debug('[WhisperFreeDecodeState] done', {
                nbSegments: segmentResults.length,
                realTimeFactor: result.realTimeFactor,
                nbLoopBreaks: result.nbLoopBreaks,
            });
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.state$.assign({ error: message, status: 'failed' });
            this.logger.error('[WhisperFreeDecodeState] failed', { message });
        } finally {
            await engine?.dispose();
            this.state$.isLoading.set(false);
        }
    }

    private async transcribeSegment(
        engine: WhisperEngine,
        segmentNumber: number,
        waveform: Float32Array,
    ): Promise<WhisperFreeDecodeSegmentResult> {
        const startedAtMs = Date.now();
        const transcription = await engine.transcribe(
            waveform,
            new AsrTranscriptionRequest(WhisperFreeDecodeState.LANGUAGE_TAG),
        );

        return WhisperFreeDecodeSegmentResult.fromTranscription(
            segmentNumber,
            AudioFormat.getDurationMs(waveform.length),
            Date.now() - startedAtMs,
            transcription,
        );
    }

    /** @throws {FixtureException} When the manifest lists no segment. */
    private async readSegmentNumbers(fixtureDirectory: string): Promise<number[]> {
        const json = await new File(`file://${fixtureDirectory}/segments.json`).text();
        const manifest = WhisperFreeDecodeState.WINDOW_MANIFEST_SCHEMA.parse(JSON.parse(json));
        const segmentNumbers = manifest.map((entry) => entry.segment).sort((left, right) => left - right);
        if (segmentNumbers.length === 0) {
            throw new FixtureException('Segment manifest declares no segment', 'FIXTURE_EMPTY');
        }

        return segmentNumbers;
    }

    /** Decodes `window_NN.wav` for each segment number, in the same order. */
    private async decodeSegments(segmentNumbers: readonly number[], fixtureDirectory: string): Promise<Float32Array[]> {
        const waveforms: Float32Array[] = [];
        for (const segmentNumber of segmentNumbers) {
            const fileName = `window_${String(segmentNumber).padStart(2, '0')}.wav`;
            waveforms.push(await this.audioFileDecoder.decodeFile(`${fixtureDirectory}/${fileName}`));
        }

        return waveforms;
    }

    private async writeRunArchive(fixtureDirectory: string, result: WhisperFreeDecodeResult): Promise<void> {
        const archiveFile = new File(`file://${fixtureDirectory}/${WhisperFreeDecodeState.RESULTS_FILE}`);
        await archiveFile.write(JSON.stringify(result));
        this.logger.debug('[WhisperFreeDecodeState] run archive written', { archivePath: archiveFile.uri });
    }

    /** @throws {FixtureException} When no segment was transcribed. */
    private requireResult(): WhisperFreeDecodeResult {
        const result = this.state$.result.get();
        if (result == null) {
            throw new FixtureException('No benchmark result to write', 'FIXTURE_EMPTY');
        }

        return result;
    }

    private static recordSegmentMetrics(
        metricsWriter: BenchMetricsWriter,
        segment: WhisperFreeDecodeSegmentResult,
    ): void {
        const labels = { segment: segment.segmentNumber };
        metricsWriter.record('segment_encode_ms', segment.encodeMs, 'ms', labels);
        metricsWriter.record('segment_decode_ms', segment.decodeMs, 'ms', labels);
        metricsWriter.record('segment_wall_ms', segment.wallMs, 'ms', labels);
        metricsWriter.record('segment_audio_ms', segment.audioDurationMs, 'ms', labels);
        metricsWriter.record('segment_rtf', segment.realTimeFactor, 'ratio', labels);
        metricsWriter.record('segment_nb_tokens', segment.nbGeneratedTokens, 'count', labels);
        metricsWriter.record('segment_nb_steps', segment.nbDecodeSteps, 'count', labels);
        metricsWriter.record('segment_nb_loop_breaks', segment.nbLoopBreaks, 'count', labels);
    }

    private static recordRunMetrics(
        metricsWriter: BenchMetricsWriter,
        result: WhisperFreeDecodeResult,
        encryptionRoundTrip: EncryptionRoundTripTiming,
    ): void {
        metricsWriter.record('run_nb_segments', result.segments.length, 'count', {});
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
