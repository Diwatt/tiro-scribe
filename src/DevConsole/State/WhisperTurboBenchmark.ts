import { observable } from '@legendapp/state';
import { File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { WhisperTurboRunner } from '../Benchmark/WhisperTurboRunner';
import { WhisperTurboRunnerFactory } from '../Benchmark/WhisperTurboRunnerFactory';
import { TeacherForcingFixture } from '../Data/TeacherForcingFixture';
import { WhisperDecodeMode } from '@/InferenceModel/Asr';
import { WhisperTurboBenchmarkResult } from '../Data/WhisperTurboBenchmarkResult';
import { WhisperTurboBenchmarkSnapshot } from '../Data/WhisperTurboBenchmarkSnapshot';
import { FixtureException } from '../Fixture/FixtureException';
import { AudioSegmentExtractor } from '../Ingest/AudioSegmentExtractor';

/**
 * WhisperTurboBenchmark – Device bench 3.4, measure A: end-to-end timing of
 * the turbo .pte pair over the 20 podcast windows, in teacher-forcing (the
 * full decoding loop is not integrated yet), on the real RNE runtime.
 * Memory (peak RSS) and thread count are NOT collected here: they come from
 * adb (`/proc/<pid>/status` VmHWM + Threads) at the end of the run.
 */
export class WhisperTurboBenchmark {
    private static readonly DEFAULT_ENCODER_FILE = 'turbo_encode_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_STATE_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_FIXTURE_FILE = 'device_teacher_forcing.json';
    /** Run archive written next to the inputs: per-window encode stats in execution
     * order (thermal-drift analysis, bench 3.4). */
    private static readonly RESULTS_FILE = 'whisper_bench_results.json';
    private static readonly SAMPLE_RATE_HZ = 16_000;
    private static readonly MS_PER_SECOND = 1000;
    /** Thermal break between the two decoding modes so the second one starts
     * from a cool SoC — a 10 min wall-clock pause, injected shorter in tests. */
    public static readonly COOLDOWN_BETWEEN_MODES_MS = 600_000;

    public readonly state$ = observable(WhisperTurboBenchmarkSnapshot.create());

    public constructor(
        private readonly logger: AppLogger = Container.get(AppLogger),
        private readonly segmentExtractor: AudioSegmentExtractor,
        private readonly runnerFactory: WhisperTurboRunnerFactory,
        private readonly cooldownBetweenModesMs: number = WhisperTurboBenchmark.COOLDOWN_BETWEEN_MODES_MS,
    ) {}

    public get isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public get snapshot(): WhisperTurboBenchmarkSnapshot {
        return WhisperTurboBenchmarkSnapshot.create(
            this.state$.isLoading.get(),
            this.state$.status.get(),
            this.state$.result.get(),
            this.state$.error.get(),
        );
    }

    public async runFromDefaults(): Promise<void> {
        const documents = Paths.document.uri.replace('file://', '');
        await this.run(
            `${documents}${WhisperTurboBenchmark.DEFAULT_ENCODER_FILE}`,
            `${documents}${WhisperTurboBenchmark.DEFAULT_STATE_FILE}`,
            `${documents}${WhisperTurboBenchmark.DEFAULT_FIXTURE_FILE}`,
            documents,
        );
    }

    public async run(
        encoderPath: string,
        statePath: string,
        fixturePath: string,
        windowDirectory: string,
    ): Promise<void> {
        this.state$.set({ ...WhisperTurboBenchmarkSnapshot.create(), isLoading: true, status: 'loading fixture' });

        try {
            const fixture = await this.readFixture(fixturePath);
            this.assertVariantMatchesPrograms(fixture, encoderPath, statePath);
            const modeNames = fixture.modeNames();
            const windowNames = fixture.windowNames(modeNames[0]);
            if (windowNames.length === 0) {
                throw new FixtureException('Teacher-forcing fixture declares no windows', 'FIXTURE_EMPTY');
            }

            this.state$.status.set('reading wav files');
            const waveforms = await this.readWaveforms(windowNames, windowDirectory);
            const audioDurationMs = this.totalAudioDurationMs(waveforms);

            this.state$.status.set('loading programs');
            const runner = await this.runnerFactory.create(fixture.suppressTokens);
            try {
                const loadLatencyMs = await runner.load(encoderPath, statePath);
                const encoderBackends = runner.encoderBackends();
                const stateBackends = runner.stateBackends();
                this.logger.debug('[WhisperTurboBenchmark] programs loaded', {
                    loadLatencyMs,
                    encoderBackends,
                    stateBackends,
                });

                const modeResults = [];
                for (const [modeIndex, mode] of modeNames.entries()) {
                    if (modeIndex > 0) {
                        this.state$.status.set(`cooling down ${Math.round(this.cooldownBetweenModesMs / 60_000)} min before ${mode}`);
                        await this.sleep(this.cooldownBetweenModesMs);
                    }
                    this.state$.status.set(`running ${mode}`);
                    const modeResult = this.runMode(runner, fixture, windowNames, waveforms, mode, audioDurationMs);
                    modeResults.push(modeResult);
                    this.state$.result.set(
                        WhisperTurboBenchmarkResult.create(loadLatencyMs, encoderBackends, stateBackends, [...modeResults]),
                    );
                }

                this.state$.status.set('persisting run archive');
                await this.persistRunArchive(windowDirectory);

                this.state$.status.set('done');
            } finally {
                runner.dispose();
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.state$.status.set('failed');
            this.logger.error('[WhisperTurboBenchmark] failed', { message });
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    public dismissError(): void {
        this.state$.error.set(null);
    }

    /** Persists the full result (both modes, per-window stats in execution order)
     * as JSON next to the bench inputs — the run archive for post-run analysis. */
    private async persistRunArchive(windowDirectory: string): Promise<void> {
        const result = this.state$.result.get();
        if (result == null) {
            throw new FixtureException('No bench result to persist', 'FIXTURE_EMPTY');
        }
        const archiveFile = new File(`file://${windowDirectory}${WhisperTurboBenchmark.RESULTS_FILE}`);
        await archiveFile.write(JSON.stringify(result));
        this.logger.debug('[WhisperTurboBenchmark] run archive persisted', { archivePath: archiveFile.uri });
    }

    private sleep(durationMs: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, durationMs));
    }

    private runMode(
        runner: WhisperTurboRunner,
        fixture: TeacherForcingFixture,
        windowNames: readonly string[],
        waveforms: ReadonlyMap<string, Float32Array>,
        mode: WhisperDecodeMode,
        audioDurationMs: number,
    ) {
        runner.beginMode();
        const windows = windowNames.map((windowName) =>
            runner.runWindow(
                windowName,
                this.requireWaveform(waveforms, windowName),
                fixture.segments(windowName, mode),
                mode,
            ),
        );

        return runner.endMode(mode, audioDurationMs, windows);
    }

    /** The bench only makes sense against the variant that generated the
     * reference: an int8 run replaying an fp32 reference would report bogus
     * argmax mismatches (bench 3.4, 12/11). */
    private assertVariantMatchesPrograms(
        fixture: TeacherForcingFixture,
        encoderPath: string,
        statePath: string,
    ): void {
        const reference = fixture.referenceFileNames();
        const encoderFile = encoderPath.split('/').pop() ?? encoderPath;
        const stateFile = statePath.split('/').pop() ?? statePath;
        if (reference.encoder !== encoderFile || reference.state !== stateFile) {
            throw new FixtureException(
                `Fixture was generated with '${reference.encoder}' + '${reference.state}' but the bench loads ` +
                    `'${encoderFile}' + '${stateFile}' — regenerate the fixture for this variant`,
                'FIXTURE_VARIANT_MISMATCH',
            );
        }
    }

    private async readWaveforms(
        windowNames: readonly string[],
        windowDirectory: string,
    ): Promise<Map<string, Float32Array>> {
        const waveforms = new Map<string, Float32Array>();
        for (const windowName of windowNames) {
            const path = `${windowDirectory}${windowName}.wav`;
            const waveform = await this.segmentExtractor.readFullPcm(path);
            if (waveform.length !== WhisperTurboRunner.WAVEFORM_SAMPLES) {
                throw new FixtureException(
                    `${windowName}.wav has ${waveform.length} samples, expected ${WhisperTurboRunner.WAVEFORM_SAMPLES}`,
                    'FIXTURE_WINDOW_LENGTH',
                );
            }
            waveforms.set(windowName, waveform);
        }

        return waveforms;
    }

    private requireWaveform(waveforms: ReadonlyMap<string, Float32Array>, windowName: string): Float32Array {
        const waveform = waveforms.get(windowName);
        if (waveform == null) {
            throw new FixtureException(`No decoded waveform for '${windowName}'`, 'FIXTURE_MISSING_WINDOW');
        }

        return waveform;
    }

    private totalAudioDurationMs(waveforms: ReadonlyMap<string, Float32Array>): number {
        let totalMs = 0;
        for (const waveform of waveforms.values()) {
            totalMs += (waveform.length / WhisperTurboBenchmark.SAMPLE_RATE_HZ) * WhisperTurboBenchmark.MS_PER_SECOND;
        }

        return totalMs;
    }

    private async readFixture(fixturePath: string): Promise<TeacherForcingFixture> {
        const raw = await new File(`file://${fixturePath}`).text();

        return TeacherForcingFixture.parse(raw);
    }
}

Container.register(
    WhisperTurboBenchmark,
    () =>
        new WhisperTurboBenchmark(
            Container.get(AppLogger),
            Container.get(AudioSegmentExtractor),
            Container.get(WhisperTurboRunnerFactory),
        ),
);
