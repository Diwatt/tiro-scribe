import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { BenchmarkException } from '@/DevConsole/Exception/BenchmarkException';
import { SpectrogramBenchmarkState } from '@/DevConsole/State/SpectrogramBenchmarkState';

describe('SpectrogramBenchmarkState', () => {
    const AUDIO_DURATION_MS = 1000;

    const createBenchmark = (): SpectrogramBenchmarkState =>
        new SpectrogramBenchmarkState(Container.get(AppLogger), AUDIO_DURATION_MS);

    it('starts idle with no result', () => {
        const benchmark = createBenchmark();

        expect(benchmark.isLoading()).toBe(false);
        expect(benchmark.state$.get().results).toEqual([]);
    });

    it('produces one timing result for the log-mel front-end', async () => {
        const benchmark = createBenchmark();

        await benchmark.run();

        const results = benchmark.state$.get().results;
        expect(results).toHaveLength(1);
        expect(results[0].label).toContain('Log-mel 128');
    });

    it('reports the injected audio duration', async () => {
        const benchmark = createBenchmark();

        await benchmark.run();

        expect(benchmark.state$.get().results[0].audioDurationMs).toBe(AUDIO_DURATION_MS);
    });

    it('reports a positive compute time consistent with the real-time factor', async () => {
        const benchmark = createBenchmark();

        await benchmark.run();

        for (const result of benchmark.state$.get().results) {
            expect(result.computeMs).toBeGreaterThan(0);
            expect(result.realTimeFactor).toBeCloseTo(result.computeMs / result.audioDurationMs, 10);
        }
    });

    it('clears the loading flag when the run completes', async () => {
        const benchmark = createBenchmark();

        await benchmark.run();

        expect(benchmark.isLoading()).toBe(false);
    });

    it('reports a non-positive audio duration in the snapshot error', async () => {
        const benchmark = new SpectrogramBenchmarkState(Container.get(AppLogger), -1);

        await expect(benchmark.run()).rejects.toThrow(BenchmarkException);

        expect(benchmark.state$.get().error).toContain('positive audio duration');
        expect(benchmark.isLoading()).toBe(false);
    });

    it('synthesizes as many samples as the duration covers at 16 kHz', () => {
        const tone = createBenchmark().synthesizeTone(AUDIO_DURATION_MS);

        expect(tone.length).toBe(AudioFormat.SAMPLE_RATE_HZ);
        expect(Math.max(...tone)).toBeLessThanOrEqual(SpectrogramBenchmarkState.TONE_AMPLITUDE + 1e-6);
    });
});
