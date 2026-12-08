import { observable } from '@legendapp/state';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import { Pitch, type PitchEstimate } from '@/InferenceModel/Pitch';
import type { PitchConfig } from '@/InferenceModel/Pitch/PitchConfig';
import { Vad } from '@/InferenceModel/Vad';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { BenchCheckSnapshot } from '../Value/BenchCheckSnapshot';
import { SmokeCheck, SmokeCheckId, SmokeCheckStatus } from '../Value/SmokeCheck';

/**
 * ViewModel of the VAD/Pitch smoke test card: loads the real models through the registry and checks them on known
 * inputs (recorded speech, digital silence, 220/440/880 Hz tones), so a broken model shows up here rather than
 * inside the pipeline.
 */
export class VadPitchSmokeState {
    public static readonly NB_SILENCE_WINDOWS = 10;
    public static readonly TONE_AMPLITUDE = 0.5;
    public static readonly NB_TONE_FRAMES = 10;
    /** Relative pitch error allowed on a pure tone. */
    public static readonly TONE_TOLERANCE = 0.01;
    public static readonly MIN_VOICE_PROBABILITY = 0.7;
    public static readonly MAX_SILENCE_PROBABILITY = 0.3;
    private static readonly DEFAULT_WAV_FILE_NAME = 'speech_thomas_16k.wav';
    private static readonly TONE_CHECK_IDS: ReadonlyMap<number, SmokeCheckId> = new Map([
        [220, SmokeCheckId.PitchTone220],
        [440, SmokeCheckId.PitchTone440],
        [880, SmokeCheckId.PitchTone880],
    ]);

    public readonly state$ = observable(new BenchCheckSnapshot(VadPitchSmokeState.createPendingChecks()));
    public readonly voiceWavPath$ = observable(
        `${Paths.document.uri.replace('file://', '')}${VadPitchSmokeState.DEFAULT_WAV_FILE_NAME}`,
    );

    public constructor(
        private readonly logger: AppLogger,
        private readonly modelRegistry: InferenceModelRegistry,
        private readonly audioFileDecoder: AudioFileDecoder,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public setVoiceWavPath(path: string): void {
        this.voiceWavPath$.set(path);
    }

    public async runWithFormValues(): Promise<void> {
        await this.run(this.voiceWavPath$.get());
    }

    /** @throws {BenchmarkException} When the voice audio is empty, after reporting it in the state. */
    public async run(voiceWavPath: string): Promise<void> {
        this.state$.set(new BenchCheckSnapshot(VadPitchSmokeState.createPendingChecks(), true));

        try {
            const voiceSamples = await this.audioFileDecoder.decodeFile(voiceWavPath);
            if (voiceSamples.length === 0) {
                throw new BenchmarkException('Voice audio is empty', 'SMOKE_AUDIO_EMPTY');
            }

            await this.checkVad(voiceSamples);
            await this.checkPitch();
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[VadPitchSmokeState] failed', { message });
            throw error;
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    private async checkVad(voiceSamples: Float32Array): Promise<void> {
        const vad = await this.modelRegistry.getModel<Vad>(Vad.CAPABILITY);
        const windowSamples = vad.getConfig().windowSamples;

        this.markRunning(SmokeCheckId.VadVoice);
        vad.reset();
        const voiceProbabilities: number[] = [];
        for (const segment of VadPitchSmokeState.splitIntoFrames(voiceSamples, windowSamples)) {
            voiceProbabilities.push(await vad.run(segment));
        }
        this.completeProbabilityCheck(SmokeCheckId.VadVoice, 'voice', voiceProbabilities, true);

        this.markRunning(SmokeCheckId.VadSilence);
        vad.reset();
        const silenceProbabilities: number[] = [];
        const silenceFrame = new Float32Array(windowSamples);
        for (let index = 0; index < VadPitchSmokeState.NB_SILENCE_WINDOWS; index += 1) {
            silenceProbabilities.push(await vad.run(silenceFrame));
        }
        this.completeProbabilityCheck(SmokeCheckId.VadSilence, 'silence', silenceProbabilities, false);
    }

    private async checkPitch(): Promise<void> {
        const pitch = await this.modelRegistry.getModel<Pitch>(Pitch.CAPABILITY);
        const config = pitch.getConfig();

        for (const [toneHz, checkId] of VadPitchSmokeState.TONE_CHECK_IDS) {
            this.markRunning(checkId);
            await this.completeToneCheck(pitch, config, toneHz, checkId);
        }

        this.markRunning(SmokeCheckId.PitchSilence);
        await this.completePitchSilenceCheck(pitch, config);
    }

    /** Passes when the median voiced pitch is within tolerance of the tone frequency. */
    private async completeToneCheck(
        pitch: Pitch,
        config: PitchConfig,
        toneHz: number,
        checkId: SmokeCheckId,
    ): Promise<void> {
        const estimates = await this.estimateTonePitch(pitch, config, toneHz);
        const voicedHz = estimates.filter((estimate) => estimate.hz > 0).map((estimate) => estimate.hz);
        const medianHz = VadPitchSmokeState.getMedian(voicedHz);
        const relativeError = Math.abs(medianHz - toneHz) / toneHz;
        const summary = `target ${toneHz} Hz, measured ${medianHz.toFixed(2)} Hz over ${estimates.length} frames`;
        const isPassed = voicedHz.length > 0 && relativeError <= VadPitchSmokeState.TONE_TOLERANCE;
        let failureReason: string | null = null;
        if (voicedHz.length === 0) {
            failureReason = 'no voiced frame: CREPE returned no frequency estimate';
        } else if (!isPassed) {
            failureReason = `median ${medianHz.toFixed(2)} Hz deviates by ${(relativeError * 100).toFixed(2)}% from ${toneHz} Hz (tolerance 1%)`;
        }
        this.completeCheck(checkId, isPassed, summary, failureReason);
    }

    /** Passes when no silent frame is reported as voiced. */
    private async completePitchSilenceCheck(pitch: Pitch, config: PitchConfig): Promise<void> {
        const silenceFrame = new Float32Array(config.frameSamples);
        const estimates: PitchEstimate[] = [];
        for (let index = 0; index < VadPitchSmokeState.NB_TONE_FRAMES; index += 1) {
            estimates.push(await pitch.run(silenceFrame));
        }
        const nbVoiced = estimates.filter((estimate) => estimate.hz > 0).length;
        const isPassed = nbVoiced === 0;
        this.completeCheck(
            SmokeCheckId.PitchSilence,
            isPassed,
            `${estimates.length - nbVoiced}/${estimates.length} frames unvoiced`,
            isPassed ? null : `${nbVoiced} silent frames came back voiced (hz > 0)`,
        );
    }

    private async estimateTonePitch(pitch: Pitch, config: PitchConfig, toneHz: number): Promise<PitchEstimate[]> {
        const tone = VadPitchSmokeState.synthesizeTone(
            toneHz,
            config.sampleRateHz,
            config.frameSamples * VadPitchSmokeState.NB_TONE_FRAMES,
        );
        const estimates: PitchEstimate[] = [];
        for (let frameIndex = 0; frameIndex < VadPitchSmokeState.NB_TONE_FRAMES; frameIndex += 1) {
            const offset = frameIndex * config.frameSamples;
            estimates.push(await pitch.run(tone.subarray(offset, offset + config.frameSamples)));
        }

        return estimates;
    }

    /** Voice passes above the threshold, silence below it. */
    private completeProbabilityCheck(
        checkId: SmokeCheckId,
        label: string,
        probabilities: readonly number[],
        isVoice: boolean,
    ): void {
        const mean = probabilities.reduce((total, value) => total + value, 0) / probabilities.length;
        const threshold = isVoice
            ? VadPitchSmokeState.MIN_VOICE_PROBABILITY
            : VadPitchSmokeState.MAX_SILENCE_PROBABILITY;
        const isPassed = isVoice ? mean > threshold : mean < threshold;
        this.completeCheck(
            checkId,
            isPassed,
            `${label}: mean ${mean.toFixed(3)} over ${probabilities.length} segments`,
            isPassed
                ? null
                : `mean probability ${mean.toFixed(3)} ${isVoice ? 'did not exceed' : 'did not stay below'} ${threshold}`,
        );
    }

    private markRunning(checkId: SmokeCheckId): void {
        this.updateCheck(checkId, SmokeCheckStatus.Running, '', null);
    }

    private completeCheck(
        checkId: SmokeCheckId,
        isPassed: boolean,
        summary: string,
        failureReason: string | null,
    ): void {
        this.updateCheck(checkId, isPassed ? SmokeCheckStatus.Passed : SmokeCheckStatus.Failed, summary, failureReason);
    }

    /** @throws {BenchmarkException} When the check is not in the state. */
    private updateCheck(
        checkId: SmokeCheckId,
        status: SmokeCheckStatus,
        summary: string,
        failureReason: string | null,
    ): void {
        const checks = this.state$.checks.get();
        if (!checks.some((check) => check.id === checkId)) {
            throw new BenchmarkException(`Smoke check ${checkId} is missing from the state`, 'SMOKE_CHECK_MISSING');
        }
        this.state$.checks.set(
            checks.map((check) => (check.id === checkId ? check.withStatus(status, summary, failureReason) : check)),
        );
    }

    private static createPendingChecks(): SmokeCheck[] {
        return [
            SmokeCheck.create(SmokeCheckId.VadVoice, 'VAD speech probability (voice)'),
            SmokeCheck.create(SmokeCheckId.VadSilence, 'VAD speech probability (silence)'),
            ...[...VadPitchSmokeState.TONE_CHECK_IDS].map(([toneHz, checkId]) =>
                SmokeCheck.create(checkId, `Pitch ${toneHz} Hz tone`),
            ),
            SmokeCheck.create(SmokeCheckId.PitchSilence, 'Pitch silence (unvoiced)'),
        ];
    }

    private static synthesizeTone(frequencyHz: number, sampleRateHz: number, nbSamples: number): Float32Array {
        const tone = new Float32Array(nbSamples);
        for (let index = 0; index < nbSamples; index += 1) {
            tone[index] =
                VadPitchSmokeState.TONE_AMPLITUDE * Math.sin((2 * Math.PI * frequencyHz * index) / sampleRateHz);
        }

        return tone;
    }

    /** Consecutive full segments; a trailing partial segment is dropped. */
    private static splitIntoFrames(samples: Float32Array, windowSamples: number): Float32Array[] {
        const segments: Float32Array[] = [];
        for (let offset = 0; offset + windowSamples <= samples.length; offset += windowSamples) {
            segments.push(samples.slice(offset, offset + windowSamples));
        }

        return segments;
    }

    private static getMedian(values: readonly number[]): number {
        if (values.length === 0) {
            return 0;
        }
        const sorted = [...values].sort((left, right) => left - right);
        const middle = Math.floor(sorted.length / 2);

        return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
    }
}

Container.register(
    VadPitchSmokeState,
    () =>
        new VadPitchSmokeState(
            Container.get(AppLogger),
            Container.get(InferenceModelRegistry),
            Container.get(AudioFileDecoder),
        ),
);
