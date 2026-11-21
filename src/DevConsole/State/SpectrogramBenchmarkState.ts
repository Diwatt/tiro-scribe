import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { AsrMelSpectrogram } from '@/InferenceModel/Asr';
import { SpectrogramBenchmarkResult } from '../Data/SpectrogramBenchmarkResult';
import { SpectrogramBenchmarkSnapshot } from '../Data/SpectrogramBenchmarkSnapshot';
import { BenchmarkException } from '../Exception/BenchmarkException';

/** ViewModel of the spectrogram benchmark card: times the JS log-mel (Parakeet front-end) on a synthetic tone. */
export class SpectrogramBenchmarkState {
    public static readonly TONE_FREQUENCY_HZ = 440;
    public static readonly TONE_AMPLITUDE = 0.1;
    /** One ASR window. */
    public static readonly AUDIO_DURATION_MS = 28_000;
    public static readonly NB_MEL_FILTERS = 128;
    public static readonly NB_FREQUENCY_BINS = AsrMelSpectrogram.N_FFT / 2 + 1;

    public readonly state$ = observable(new SpectrogramBenchmarkSnapshot());

    public constructor(
        private readonly logger: AppLogger,
        private readonly audioDurationMs: number = SpectrogramBenchmarkState.AUDIO_DURATION_MS,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    /** @throws {BenchmarkException} When the audio duration is not positive, after reporting it in the state. */
    public async run(): Promise<void> {
        this.state$.set(new SpectrogramBenchmarkSnapshot(true));

        try {
            if (!(this.audioDurationMs > 0)) {
                throw new BenchmarkException(
                    `Spectrogram benchmark needs a positive audio duration, received ${this.audioDurationMs} ms`,
                    'BENCH_INVALID_DURATION',
                );
            }
            this.state$.results.set([this.timeMelSpectrogram()]);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[SpectrogramBenchmarkState] failed', { message });
            throw error;
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    public synthesizeTone(durationMs: number): Float32Array {
        const nbSamples = Math.floor(AudioFormat.getNbSamplesOf(durationMs));
        const tone = new Float32Array(nbSamples);
        for (let index = 0; index < nbSamples; index += 1) {
            tone[index] =
                SpectrogramBenchmarkState.TONE_AMPLITUDE *
                Math.sin((2 * Math.PI * SpectrogramBenchmarkState.TONE_FREQUENCY_HZ * index) / AudioFormat.SAMPLE_RATE_HZ);
        }

        return tone;
    }

    private timeMelSpectrogram(): SpectrogramBenchmarkResult {
        const spectrogram = AsrMelSpectrogram.create(SpectrogramBenchmarkState.createFlatMelFilters());
        const samples = this.synthesizeTone(this.audioDurationMs);
        const startedAtMs = performance.now();
        spectrogram.compute(samples);

        return SpectrogramBenchmarkResult.create(
            'Log-mel 128 (Parakeet front-end)',
            this.audioDurationMs,
            performance.now() - startedAtMs,
        );
    }

    /** Filter values do not change the cost, only the matrix size does. */
    private static createFlatMelFilters(): readonly (readonly number[])[] {
        return Array.from({ length: SpectrogramBenchmarkState.NB_MEL_FILTERS }, () =>
            new Array<number>(SpectrogramBenchmarkState.NB_FREQUENCY_BINS).fill(1),
        );
    }
}

Container.register(SpectrogramBenchmarkState, () => new SpectrogramBenchmarkState(Container.get(AppLogger)));
