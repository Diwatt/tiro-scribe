import { observable } from '@legendapp/state';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { AsrMelSpectrogram } from '@/InferenceModel/Asr';
import type { MelSpectrogramExtractor } from '@/InferenceModel/Spectrogram';
import { LogMelSpectrogramOptions, MelSpectrogram, NativeMelSpectrogramExtractor } from '@/InferenceModel/Spectrogram';
import { PcmSampleConverter } from '@/Math';
import { SpectrogramParityResult, SpectrogramParityVerdict } from '../Data/SpectrogramParityResult';
import { SpectrogramParitySnapshot } from '../Data/SpectrogramParitySnapshot';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { AudioFileReader } from '../Ingest/AudioFileReader';

/**
 * ViewModel of the spectrogram parity card: computes the log-mel of the same audio with the validated JS
 * implementation and with the native extractor, and passes when both match within tolerance.
 */
export class SpectrogramParityState {
    public static readonly MAX_ABSOLUTE_DIFFERENCE = 0.001;
    public static readonly MIN_COSINE_SIMILARITY = 0.9999;
    public static readonly NB_MEL_BINS = AsrMelSpectrogram.NUM_MELS;
    public static readonly FRAME_SHIFT_MS = 10;
    public static readonly FRAME_LENGTH_MS = 25;
    public static readonly PRE_EMPHASIS_COEFFICIENT = 0.97;
    private static readonly DEFAULT_WAV_FILE_NAME = 'speech_thomas_16k.wav';
    private static readonly DEFAULT_FILTERS_FILE_NAME = 'mel_filters.json';

    public readonly state$ = observable(new SpectrogramParitySnapshot());
    public readonly wavPath$ = observable(SpectrogramParityState.getDocumentsPath(SpectrogramParityState.DEFAULT_WAV_FILE_NAME));
    public readonly filtersPath$ = observable(
        SpectrogramParityState.getDocumentsPath(SpectrogramParityState.DEFAULT_FILTERS_FILE_NAME),
    );

    public constructor(
        private readonly logger: AppLogger,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly fileReader: AudioFileReader,
        private readonly nativeExtractor: MelSpectrogramExtractor,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public setWavPath(path: string): void {
        this.wavPath$.set(path);
    }

    public setFiltersPath(path: string): void {
        this.filtersPath$.set(path);
    }

    /** @throws {BenchmarkException} When the audio is empty or the spectrograms share no frame. */
    public async run(): Promise<void> {
        this.state$.set(new SpectrogramParitySnapshot(true));

        try {
            const samples = await this.audioFileDecoder.decodeFile(this.wavPath$.get());
            if (samples.length === 0) {
                throw new BenchmarkException('Parity audio is empty', 'PARITY_AUDIO_EMPTY');
            }
            const filters = await this.readMelFilters();

            const jsMel = AsrMelSpectrogram.create(filters.data).compute(samples);
            const nbJsFrames = Math.floor(samples.length / AsrMelSpectrogram.HOP_LENGTH);

            const options = new LogMelSpectrogramOptions(
                AudioFormat.SAMPLE_RATE_HZ,
                SpectrogramParityState.NB_MEL_BINS,
                SpectrogramParityState.FRAME_SHIFT_MS,
                SpectrogramParityState.FRAME_LENGTH_MS,
                SpectrogramParityState.PRE_EMPHASIS_COEFFICIENT,
            );
            const nativeStartedAtMs = performance.now();
            const nativeMel = await this.nativeExtractor.extractLogMelSpectrogram(
                this.sampleConverter.float32ToInt16(samples),
                options,
            );
            const nativeComputeMs = performance.now() - nativeStartedAtMs;

            const result = SpectrogramParityState.compare(jsMel, nbJsFrames, nativeMel, nativeComputeMs);
            this.state$.result.set(result);
            this.logger.info('[SpectrogramParityState] completed', { verdict: result.verdict });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[SpectrogramParityState] failed', { message });
            throw error;
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    private async readMelFilters() {
        const json = await this.fileReader.readText(this.filtersPath$.get());

        return AsrMelSpectrogram.FILTERS_SCHEMA.parse(JSON.parse(json));
    }

    /** Max absolute difference and cosine similarity over the frames both spectrograms share. */
    private static compare(
        jsMel: Float32Array,
        nbJsFrames: number,
        nativeMel: MelSpectrogram,
        nativeComputeMs: number,
    ): SpectrogramParityResult {
        const nbComparedFrames = Math.min(nbJsFrames, nativeMel.nbFrames);
        const nbBins = SpectrogramParityState.NB_MEL_BINS;
        if (nbComparedFrames <= 0) {
            throw new BenchmarkException(
                `No overlapping frames between JS (${nbJsFrames}) and native (${nativeMel.nbFrames})`,
                'PARITY_NO_OVERLAP',
            );
        }

        let maxAbsoluteDifference = 0;
        let dotProduct = 0;
        let jsSquareSum = 0;
        let nativeSquareSum = 0;
        for (let index = 0; index < nbComparedFrames * nbBins; index += 1) {
            const jsValue = jsMel[index];
            const nativeValue = nativeMel.values[index];
            maxAbsoluteDifference = Math.max(maxAbsoluteDifference, Math.abs(jsValue - nativeValue));
            dotProduct += jsValue * nativeValue;
            jsSquareSum += jsValue * jsValue;
            nativeSquareSum += nativeValue * nativeValue;
        }
        const cosineSimilarity =
            jsSquareSum > 0 && nativeSquareSum > 0 ? dotProduct / (Math.sqrt(jsSquareSum) * Math.sqrt(nativeSquareSum)) : 0;
        const isWithinTolerance =
            maxAbsoluteDifference <= SpectrogramParityState.MAX_ABSOLUTE_DIFFERENCE &&
            cosineSimilarity >= SpectrogramParityState.MIN_COSINE_SIMILARITY;

        return new SpectrogramParityResult(
            nbJsFrames,
            nativeMel.nbFrames,
            nbComparedFrames,
            maxAbsoluteDifference,
            cosineSimilarity,
            nativeComputeMs,
            isWithinTolerance ? SpectrogramParityVerdict.Passed : SpectrogramParityVerdict.Failed,
        );
    }

    private static getDocumentsPath(fileName: string): string {
        return `${Paths.document.uri.replace('file://', '')}${fileName}`;
    }
}

Container.register(
    SpectrogramParityState,
    () =>
        new SpectrogramParityState(
            Container.get(AppLogger),
            Container.get(AudioFileDecoder),
            Container.get(PcmSampleConverter),
            Container.get(AudioFileReader),
            Container.get(NativeMelSpectrogramExtractor),
        ),
);
