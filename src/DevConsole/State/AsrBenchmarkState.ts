import { observable } from '@legendapp/state';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { ParakeetTranscriberFactory } from '../Benchmark/ParakeetTranscriberFactory';
import type { TranscriberFactory } from '../Benchmark/TranscriberFactory';
import { AsrBenchmarkResult } from '../Data/AsrBenchmarkResult';
import { AsrBenchmarkSnapshot } from '../Data/AsrBenchmarkSnapshot';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';

/** ViewModel of the ASR benchmark card: times model load and transcription of one unencrypted WAV. */
export class AsrBenchmarkState {
    private static readonly DEFAULT_WAV_FILE_NAME = 'gloria_short_60s.wav';
    private static readonly DEFAULT_LANGUAGE_TAG = 'en';

    public readonly state$ = observable(new AsrBenchmarkSnapshot());
    // Bare path: the native ExecuTorch loader rejects file:// URIs.
    public readonly wavPath$ = observable(
        `${Paths.document.uri.replace('file://', '')}${AsrBenchmarkState.DEFAULT_WAV_FILE_NAME}`,
    );
    public readonly languageTag$ = observable(AsrBenchmarkState.DEFAULT_LANGUAGE_TAG);

    public constructor(
        private readonly logger: AppLogger,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly transcriberFactory: TranscriberFactory,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public setWavPath(path: string): void {
        this.wavPath$.set(path);
    }

    public setLanguageTag(languageTag: string): void {
        this.languageTag$.set(languageTag);
    }

    public async runWithFormValues(): Promise<void> {
        await this.run(this.wavPath$.get(), this.languageTag$.get());
    }

    /** @throws {BenchmarkException} When the language is empty or the audio is empty, after reporting it in the state. */
    public async run(wavPath: string, languageTag: string): Promise<void> {
        if (languageTag.length === 0) {
            throw new BenchmarkException('Language is required', 'LANGUAGE_REQUIRED');
        }

        this.state$.set(new AsrBenchmarkSnapshot(true));

        try {
            const audio = await this.audioFileDecoder.decodeFile(wavPath);
            if (audio.length === 0) {
                throw new BenchmarkException('Audio is empty', 'AUDIO_EMPTY');
            }
            const audioDurationMs = Math.round(AudioFormat.getDurationMsOf(audio.length));

            const loadStartedAtMs = Date.now();
            const transcriber = await this.transcriberFactory.create();
            const loadMs = Date.now() - loadStartedAtMs;

            const transcribeStartedAtMs = Date.now();
            const transcript = await transcriber.transcribe(audio, languageTag);
            const transcribeMs = Date.now() - transcribeStartedAtMs;
            await transcriber.dispose();

            const result = AsrBenchmarkResult.create(transcript, audioDurationMs, loadMs, transcribeMs);
            this.state$.result.set(result);
            this.logger.debug('[AsrBenchmarkState] done', {
                loadMs,
                transcribeMs,
                audioDurationMs,
                realTimeFactor: result.realTimeFactor,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[AsrBenchmarkState] failed', { message });
            throw error;
        } finally {
            this.state$.isLoading.set(false);
        }
    }
}

Container.register(
    AsrBenchmarkState,
    () =>
        new AsrBenchmarkState(
            Container.get(AppLogger),
            Container.get(AudioFileDecoder),
            Container.get(ParakeetTranscriberFactory),
        ),
);
