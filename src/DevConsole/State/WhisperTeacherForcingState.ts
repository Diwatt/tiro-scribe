import { observable } from '@legendapp/state';
import { File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { TimestampsMode } from '@/InferenceModel/Asr';
import { WhisperTeacherForcedDecoder } from '../Benchmark/WhisperTeacherForcedDecoder';
import { WhisperTeacherForcedDecoderFactory } from '../Benchmark/WhisperTeacherForcedDecoderFactory';
import { FixtureException } from '../Exception/FixtureException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { TeacherForcingFixture } from '../Value/TeacherForcingFixture';
import type { WhisperTeacherForcingModeResult } from '../Value/WhisperTeacherForcingModeResult';
import { WhisperTeacherForcingResult } from '../Value/WhisperTeacherForcingResult';
import { WhisperTeacherForcingSnapshot } from '../Value/WhisperTeacherForcingSnapshot';

/**
 * ViewModel of the Whisper teacher-forcing benchmark card: times the turbo .pte pair over the 20 podcast segments,
 * replaying the reference tokens, in each timestamps mode the fixture declares. Writes
 * `whisper_bench_results.json` next to the inputs. Peak RSS and thread count come from adb after the run.
 */
export class WhisperTeacherForcingState {
    /** Pause between two modes so the second starts on a cool SoC. */
    public static readonly COOL_DOWN_BETWEEN_MODES_MS = 600_000;
    private static readonly DEFAULT_ENCODER_FILE = 'turbo_encode_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_STATE_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_FIXTURE_FILE = 'device_teacher_forcing.json';
    private static readonly RESULTS_FILE = 'whisper_bench_results.json';

    public readonly state$ = observable(new WhisperTeacherForcingSnapshot());

    public constructor(
        private readonly logger: AppLogger,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly decoderFactory: WhisperTeacherForcedDecoderFactory,
        private readonly coolDownBetweenModesMs: number = WhisperTeacherForcingState.COOL_DOWN_BETWEEN_MODES_MS,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public async runWithDefaultFiles(): Promise<void> {
        const documentsPath = Paths.document.uri.replace('file://', '');
        await this.run(
            `${documentsPath}${WhisperTeacherForcingState.DEFAULT_ENCODER_FILE}`,
            `${documentsPath}${WhisperTeacherForcingState.DEFAULT_STATE_FILE}`,
            `${documentsPath}${WhisperTeacherForcingState.DEFAULT_FIXTURE_FILE}`,
            documentsPath,
        );
    }

    /** Errors land in the state; they are not rethrown. */
    public async run(
        encoderPath: string,
        statePath: string,
        fixturePath: string,
        fixtureDirectory: string,
    ): Promise<void> {
        this.state$.set(new WhisperTeacherForcingSnapshot(true, 'loading fixture'));

        try {
            const fixture = TeacherForcingFixture.parse(await new File(`file://${fixturePath}`).text());
            WhisperTeacherForcingState.assertFixtureMatchesPrograms(fixture, encoderPath, statePath);
            const modes = fixture.getTimestampsModes();
            const segmentNames = fixture.getSegmentNames(modes[0]);
            if (segmentNames.length === 0) {
                throw new FixtureException('Teacher-forcing fixture declares no segments', 'FIXTURE_EMPTY');
            }

            this.state$.status.set('reading wav files');
            const waveforms = await this.decodeSegments(segmentNames, fixtureDirectory);
            const audioDurationMs = [...waveforms.values()].reduce(
                (total, waveform) => total + AudioFormat.getDurationMsOf(waveform.length),
                0,
            );

            this.state$.status.set('loading programs');
            const decoder = await this.decoderFactory.create(fixture.suppressTokens);
            try {
                const loadMs = await decoder.load(encoderPath, statePath);
                const encoderBackends = decoder.getEncoderBackends();
                const stateBackends = decoder.getStateBackends();
                this.logger.debug('[WhisperTeacherForcingState] programs loaded', {
                    loadMs,
                    encoderBackends,
                    stateBackends,
                });

                const modeResults: WhisperTeacherForcingModeResult[] = [];
                for (const [modeIndex, mode] of modes.entries()) {
                    if (modeIndex > 0) {
                        const coolDownMinutes = Math.round(this.coolDownBetweenModesMs / 60_000);
                        this.state$.status.set(`cooling down ${coolDownMinutes} min before ${mode}`);
                        await WhisperTeacherForcingState.sleep(this.coolDownBetweenModesMs);
                    }
                    this.state$.status.set(`running ${mode}`);
                    modeResults.push(this.decodeMode(decoder, fixture, segmentNames, waveforms, mode, audioDurationMs));
                    this.state$.result.set(
                        new WhisperTeacherForcingResult(loadMs, encoderBackends, stateBackends, [...modeResults]),
                    );
                }

                this.state$.status.set('writing run archive');
                await this.writeRunArchive(fixtureDirectory);

                this.state$.status.set('done');
            } finally {
                decoder.dispose();
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.assign({ error: message, status: 'failed' });
            this.logger.error('[WhisperTeacherForcingState] failed', { message });
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    private decodeMode(
        decoder: WhisperTeacherForcedDecoder,
        fixture: TeacherForcingFixture,
        segmentNames: readonly string[],
        waveforms: ReadonlyMap<string, Float32Array>,
        mode: TimestampsMode,
        audioDurationMs: number,
    ): WhisperTeacherForcingModeResult {
        decoder.startMode();
        const segments = segmentNames.map((segmentName) =>
            decoder.decodeSegment(
                segmentName,
                WhisperTeacherForcingState.requireWaveform(waveforms, segmentName),
                fixture.getSegments(segmentName, mode),
                mode,
            ),
        );

        return decoder.finishMode(mode, audioDurationMs, segments);
    }

    /** @throws {FixtureException} When a segment WAV is not exactly 30 s. */
    private async decodeSegments(
        segmentNames: readonly string[],
        fixtureDirectory: string,
    ): Promise<Map<string, Float32Array>> {
        const waveforms = new Map<string, Float32Array>();
        for (const segmentName of segmentNames) {
            const waveform = await this.audioFileDecoder.decodeFile(`${fixtureDirectory}${segmentName}.wav`);
            if (waveform.length !== WhisperTeacherForcedDecoder.NB_WAVEFORM_SAMPLES) {
                throw new FixtureException(
                    `${segmentName}.wav has ${waveform.length} samples, expected ${WhisperTeacherForcedDecoder.NB_WAVEFORM_SAMPLES}`,
                    'FIXTURE_WINDOW_LENGTH',
                );
            }
            waveforms.set(segmentName, waveform);
        }

        return waveforms;
    }

    /** Writes both modes with per-segment stats in execution order, for thermal-drift analysis. */
    private async writeRunArchive(fixtureDirectory: string): Promise<void> {
        const result = this.state$.result.get();
        if (result == null) {
            throw new FixtureException('No benchmark result to write', 'FIXTURE_EMPTY');
        }
        const archiveFile = new File(`file://${fixtureDirectory}${WhisperTeacherForcingState.RESULTS_FILE}`);
        await archiveFile.write(JSON.stringify(result));
        this.logger.debug('[WhisperTeacherForcingState] run archive written', { archivePath: archiveFile.uri });
    }

    /**
     * Replaying a reference generated with another quantization would report bogus token mismatches.
     * @throws {FixtureException} When the fixture was generated with other .pte files.
     */
    private static assertFixtureMatchesPrograms(
        fixture: TeacherForcingFixture,
        encoderPath: string,
        statePath: string,
    ): void {
        const encoderFileName = encoderPath.split('/').pop() ?? encoderPath;
        const stateFileName = statePath.split('/').pop() ?? statePath;
        if (fixture.referenceEncoderFileName !== encoderFileName || fixture.referenceStateFileName !== stateFileName) {
            throw new FixtureException(
                `Fixture was generated with '${fixture.referenceEncoderFileName}' + '${fixture.referenceStateFileName}' ` +
                    `but the benchmark loads '${encoderFileName}' + '${stateFileName}' — regenerate the fixture for this variant`,
                'FIXTURE_VARIANT_MISMATCH',
            );
        }
    }

    private static requireWaveform(waveforms: ReadonlyMap<string, Float32Array>, segmentName: string): Float32Array {
        const waveform = waveforms.get(segmentName);
        if (waveform == null) {
            throw new FixtureException(`No decoded waveform for '${segmentName}'`, 'FIXTURE_MISSING_SEGMENT');
        }

        return waveform;
    }

    private static sleep(durationMs: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, durationMs));
    }
}

Container.register(
    WhisperTeacherForcingState,
    () =>
        new WhisperTeacherForcingState(
            Container.get(AppLogger),
            Container.get(AudioFileDecoder),
            Container.get(WhisperTeacherForcedDecoderFactory),
        ),
);
