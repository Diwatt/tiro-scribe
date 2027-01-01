import { AudioCutterPolicy, VadStep } from '@/Pipeline';
import { AudioCutterTuning } from '@/Pipeline/Cut/Value/AudioCutterTuning';
import { VoicingThreshold } from '@/Pipeline/Cut/Value/VoicingThreshold';
import { AudioFormat } from '@/Core/AudioFormat';
import type { AppLogger } from '@/Core/AppLogger';
import { PcmSampleConverter } from '@/Math';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { StubAsrEngineSetting } from '../../helpers/StubAsrEngineSetting';
import type { AsrEngine, AsrTranscriptionRequest } from '@/InferenceModel/Asr';
import { AsrEngineIdentity, AsrEngineSpec, AsrTranscriptionReport, AsrTranscription, SpeechSegment, TokenGenerationReport } from '@/InferenceModel/Asr';
import type { Vad, VadConfig } from '@/InferenceModel/Vad';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { StepKey } from '@/Entity/Value/StepKey';
import type { Therapist } from '@/Entity/Therapist';
import type { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import type { ComputeTarget } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { StepDemand } from '@/Pipeline/Throttle/Value/StepDemand';
import type { Step } from '@/Pipeline/Step';
import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';

/** Shared test fakes for the pipeline step tests: a scripted VAD, a scripted
 * sequential recording reader (byte counter included) and a scripted ASR
 * engine with its factory. */

export const WINDOW_SAMPLES = 512;
export const SAMPLE_RATE_HZ = 16_000;
export const SEGMENT_MS = 32;
export const VOICE_PROBABILITY = 0.9;
export const SILENCE_PROBABILITY = 0.1;
/** Small cutting policy so tests stay tiny: a 200 ms voice run closes on a
 * 100 ms gap, splits at 2000 ms. */
export const TEST_POLICY = new AudioCutterPolicy(
    2000,
    200,
    50,
    100,
    50,
    new AudioCutterTuning(200, 0, 50),
    new VoicingThreshold(0.5, 0.35, 1),
);

/** VadStep over TEST_POLICY so the existing slicing scenarios keep their short scripts. */
export class TestPolicyVadStep extends VadStep {
    public constructor(
        sampleConverter: PcmSampleConverter,
        spokenPhraseRepository: SpokenPhraseRepository,
        encounterRepository: EncounterRepository,
        vadTrackRepository: EncounterVadTrackRepository,
        logger: AppLogger,
        jobSliceMs?: number,
    ) {
        super(
            sampleConverter,
            new StubAsrEngineSetting().asAsrEngineSetting(),
            spokenPhraseRepository,
            encounterRepository,
            vadTrackRepository,
            logger,
            jobSliceMs,
        );
    }

    protected override createCutterPolicy(): AudioCutterPolicy {
        return TEST_POLICY;
    }
}

export class StepTestVad {
    public reset = jest.fn((): void => {
        this.segmentIndex = 0;
    });
    public run: jest.Mock;
    private segmentIndex = 0;

    public constructor(private readonly probabilities: readonly number[], private readonly failAtCall: number = -1) {
        this.run = jest.fn(async (): Promise<number> => {
            const callIndex = this.run.mock.calls.length;
            if (this.failAtCall === callIndex) {
                throw new Error('vad killed mid-stream');
            }
            // deterministic from a fresh VAD state: every job re-runs the same
            // segments from the reset, so the probabilities stay segment-aligned
            // across the job replays (the production model re-computes them)
            const probability = this.probabilities[this.segmentIndex] ?? SILENCE_PROBABILITY;
            this.segmentIndex += 1;

            return probability;
        });
    }

    public getConfig(): VadConfig {
        return { sampleRateHz: SAMPLE_RATE_HZ, windowSamples: WINDOW_SAMPLES, contextSamples: 0, hiddenSize: 128 } as VadConfig;
    }

    public asVad(): Vad {
        return this as unknown as Vad;
    }
}

export class StepTestReader {
    public servedBytes = 0;
    private readonly generator: AsyncGenerator<DecryptedChunk>;

    public constructor(private readonly chunks: readonly Uint8Array[]) {
        this.generator = this.stream();
    }

    public async *stream(): AsyncGenerator<DecryptedChunk> {
        for (const data of this.chunks) {
            this.servedBytes += data.length;
            yield { data, isLast: data === this.chunks[this.chunks.length - 1] };
        }
    }

    public [Symbol.asyncIterator](): AsyncGenerator<DecryptedChunk> {
        return this.generator;
    }

    public async close(): Promise<void> {}

    public asReader(): DecryptedStreamReader {
        return this as unknown as DecryptedStreamReader;
    }
}

export class StepTestEngine implements AsrEngine {
    public readonly calls: Array<{ durationMs: number }> = [];
    public failAtCall = -1;
    /** Fails this call and every later one: the engine stays dead for the rest of the run. */
    public failFromCall = -1;
    /** The test sets it to advance the manual clock inside a transcription:
     * the job then lasts exactly what the test advanced, explicitly. */
    public onSegmentTranscribed: (() => void) | null = null;
    public readonly identity: AsrEngineIdentity;
    public readonly profile: AsrEngineSpec;
    private transcribeMock: jest.Mock;

    public constructor(
        private readonly segmentTexts: readonly string[],
        identityName = 'fake-asr',
    ) {
        this.identity = new AsrEngineIdentity(identityName, '9.9');
        this.profile = new AsrEngineSpec(this.identity, false, null);
        this.transcribeMock = jest.fn(async (audio: Float32Array, _options: AsrTranscriptionRequest): Promise<AsrTranscription> => {
            const callIndex = this.transcribeMock.mock.calls.length;
            if (this.failAtCall === callIndex || (this.failFromCall >= 0 && callIndex >= this.failFromCall)) {
                throw new Error('engine killed mid-segment');
            }
            const durationMs = Math.round((audio.length / SAMPLE_RATE_HZ) * 1000);
            this.calls.push({ durationMs });
            this.onSegmentTranscribed?.();
            const text = this.segmentTexts[callIndex - 1] ?? '';

            return new AsrTranscription(
                [new SpeechSegment(0, durationMs, text, 0.9)],
                'fr',
                [10 + callIndex, 11 + callIndex],
                new AsrTranscriptionReport(1, new TokenGenerationReport(2, 0, 1, false, 0, null), 1, 2, 3),
            );
        });
    }

    public getProfile(): AsrEngineSpec {
        return this.profile;
    }

    public async initialize(): Promise<void> {}

    public async isReady(): Promise<boolean> {
        return true;
    }

    public async dispose(): Promise<void> {}

    public async transcribe(audio: Float32Array, options: AsrTranscriptionRequest): Promise<AsrTranscription> {
        return this.transcribeMock(audio, options);
    }
}

/** Builds the encrypted-stream chunks: every 32 ms segment carries the
 * probability of the spec (the samples themselves are unused by the fake VAD). */
export const makeStreamChunks = (probabilities: readonly number[], framesPerChunk: number): Uint8Array[] => {
    const bytesPerFrame = WINDOW_SAMPLES * 2;
    const chunks: Uint8Array[] = [];
    for (let start = 0; start < probabilities.length; start += framesPerChunk) {
        const nbFrames = Math.min(framesPerChunk, probabilities.length - start);
        chunks.push(new Uint8Array(nbFrames * bytesPerFrame));
    }

    return chunks;
};

export const streamEndMs = (nbFrames: number): number => nbFrames * SEGMENT_MS;

export const msToSamples = (durationMs: number): number => Math.round(AudioFormat.getNbSamples(durationMs));

/** A scripted step for the graph tests: declares key, dependencies, cursor
 * job, model version and requirements, counts its job runs and output clears, and
 * never persists output (the worker flushes the item itself). */
export class FakeStep implements Step {
    public nbRunCalls = 0;
    public nbClearCalls = 0;
    public nbReleaseCalls = 0;
    public isEnabledForTherapist: (therapist: Therapist) => boolean = () => true;
    public readonly isCoveredByExistingTranscription = false;
    public supersededVersions: readonly string[] = [];
    public isAudioRequired = false;
    public readonly requirements: StepDemand;

    public constructor(
        public readonly key: StepKey,
        public readonly dependsOn: readonly StepKey[] = [],
        public readonly cursorUnit: CursorUnit = CursorUnit.Ms,
        public readonly modelVersion = 'fake@1',
        private readonly isReady: (encounterId: string, cursor: number) => Promise<boolean> = async (_encounterId, cursor) => cursor < 1,
        private readonly hasProducedOutput: (encounterId: string) => Promise<boolean> = async () => false,
        requirements: StepDemand = new StepDemand({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false }),
    ) {
        this.requirements = requirements;
    }

    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        return this.isReady(encounterId, cursor);
    }

    public isEnabledFor(therapist: Therapist): boolean {
        return this.isEnabledForTherapist(therapist);
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.hasProducedOutput(encounterId);
    }

    public async getPersistedCursor(_encounter: Encounter): Promise<number> {
        return 0;
    }

    /** One job advances the cursor by one; the worker checkpoints it. */
    public async runJob(
        _encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        _models: ReservedModelCollection,
        _signal: AbortSignal,
    ): Promise<number> {
        this.nbRunCalls += 1;

        return cursor + 1;
    }

    public async clearOutput(): Promise<void> {
        this.nbClearCalls += 1;
    }

    public async releaseResources(): Promise<void> {
        this.nbReleaseCalls += 1;
    }
}

/** Speech/silence script: one voiced run, one gap, one voiced run, one gap. */
export const TWO_RUN_SCRIPT = (voiceFrames: number, gapFrames: number): number[] => {
    const voice = Array.from({ length: voiceFrames }, () => VOICE_PROBABILITY);
    const silence = Array.from({ length: gapFrames }, () => SILENCE_PROBABILITY);

    return [...voice, ...silence, ...voice, ...silence];
};
