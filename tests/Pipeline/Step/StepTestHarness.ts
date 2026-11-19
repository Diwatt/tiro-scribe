import { AudioCutterPolicy } from '@/Pipeline';
import { AudioFormat } from '@/Core/AudioFormat';
import type { AsrEngine, AsrEngineProfile, AsrTranscribeOptions } from '@/InferenceModel/Asr';
import { AsrEngineIdentity, AsrTranscribeReport, AsrTranscription, SpeechSegment } from '@/InferenceModel/Asr';
import type { Vad, VadConfig } from '@/InferenceModel/Model';
import { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { StepKey } from '@/Entity/StepKey';
import type { QueueItem } from '@/Entity/QueueItem';
import { StepResult } from '@/Pipeline/Step/StepResult';
import type { Step } from '@/Pipeline/Step';
import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';

/** Shared test fakes for the pipeline step tests: a scripted VAD, a scripted
 * sequential recording reader (byte counter included) and a scripted ASR
 * engine with its factory. */

export const WINDOW_SAMPLES = 512;
export const SAMPLE_RATE_HZ = 16_000;
export const WINDOW_MS = 32;
export const VOICE_PROBABILITY = 0.9;
export const SILENCE_PROBABILITY = 0.1;
/** Small cutting policy so tests stay tiny: a 200 ms voice run closes on a
 * 100 ms gap, splits at 2000 ms. */
export const TEST_POLICY = new AudioCutterPolicy(2000, 200, 50, 100, 200, 50, 0.5, 0.35, 1);

export class StepTestVad {
    public reset = jest.fn();
    public run: jest.Mock;

    public constructor(private readonly probabilities: readonly number[], private readonly failAtCall: number = -1) {
        this.run = jest.fn(async (): Promise<number> => {
            const callIndex = this.run.mock.calls.length;
            if (this.failAtCall === callIndex) {
                throw new Error('vad killed mid-stream');
            }

            return this.probabilities[callIndex - 1] ?? SILENCE_PROBABILITY;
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
    public readonly identity: AsrEngineIdentity;
    public readonly profile: AsrEngineProfile;
    private transcribeMock: jest.Mock;

    public constructor(
        private readonly windowTexts: readonly string[],
        identityName = 'fake-asr',
        maxAudioMs = 30_000,
    ) {
        this.identity = new AsrEngineIdentity(identityName, '9.9');
        this.profile = { identity: this.identity, maxAudioMs, hasTimestamps: false } as AsrEngineProfile;
        this.transcribeMock = jest.fn(async (audio: Float32Array, _options: AsrTranscribeOptions): Promise<AsrTranscription> => {
            const callIndex = this.transcribeMock.mock.calls.length;
            if (this.failAtCall === callIndex || (this.failFromCall >= 0 && callIndex >= this.failFromCall)) {
                throw new Error('engine killed mid-window');
            }
            const durationMs = Math.round((audio.length / SAMPLE_RATE_HZ) * 1000);
            this.calls.push({ durationMs });
            const text = this.windowTexts[callIndex - 1] ?? '';

            return new AsrTranscription(
                [new SpeechSegment(0, durationMs, text, 0.9)],
                'fr',
                [10 + callIndex, 11 + callIndex],
                new AsrTranscribeReport(1, 1, 2, 0, false, 0, null, 1, 2, 3),
            );
        });
    }

    public getProfile(): AsrEngineProfile {
        return this.profile;
    }

    public async initialize(): Promise<void> {}

    public async isReady(): Promise<boolean> {
        return true;
    }

    public async dispose(): Promise<void> {}

    public async transcribe(audio: Float32Array, options: AsrTranscribeOptions): Promise<AsrTranscription> {
        return this.transcribeMock(audio, options);
    }
}

export class StepTestEngineFactory {
    public constructor(private readonly engine: StepTestEngine) {}

    public getModelIdentity(): AsrEngineIdentity {
        return this.engine.getProfile().identity;
    }

    public async create(): Promise<AsrEngine> {
        return this.engine;
    }
}

/** Builds the encrypted-stream chunks: every 32 ms window carries the
 * probability of the spec (the samples themselves are unused by the fake VAD). */
export const makeStreamChunks = (probabilities: readonly number[], windowsPerChunk: number): Uint8Array[] => {
    const bytesPerWindow = WINDOW_SAMPLES * 2;
    const chunks: Uint8Array[] = [];
    for (let start = 0; start < probabilities.length; start += windowsPerChunk) {
        const nbWindows = Math.min(windowsPerChunk, probabilities.length - start);
        chunks.push(new Uint8Array(nbWindows * bytesPerWindow));
    }

    return chunks;
};

export const streamEndMs = (nbWindows: number): number => nbWindows * WINDOW_MS;

export const msToSamples = (durationMs: number): number => Math.round(AudioFormat.nbSamplesOf(durationMs));

/** A scripted step for the graph tests: declares key, dependencies, cursor
 * unit and model version, counts its runs and output clears, and never
 * persists output (the scheduler flushes the item itself). */
export class FakeStep implements Step {
    public nbRunCalls = 0;
    public nbClearCalls = 0;
    public readonly isCoveredByExistingTranscription = false;

    public constructor(
        public readonly key: StepKey,
        public readonly dependsOn: readonly StepKey[] = [],
        public readonly cursorUnit: CursorUnit = CursorUnit.Ms,
        public readonly modelVersion = 'fake@1',
        private readonly isReady: (encounterId: string, fromOffset: number) => Promise<boolean> = async () => true,
        private readonly hasProducedOutput: (encounterId: string) => Promise<boolean> = async () => false,
    ) {}

    public async isUnitReady(encounterId: string, fromOffset: number): Promise<boolean> {
        return this.isReady(encounterId, fromOffset);
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.hasProducedOutput(encounterId);
    }

    public async run(_encounter: Encounter, queueItem: QueueItem, fromOffset: number): Promise<StepResult> {
        this.nbRunCalls += 1;
        const newOffset = fromOffset + 1;
        queueItem.setProcessingOffset(newOffset);
        queueItem.setModelVersion(this.modelVersion);

        return StepResult.create(newOffset, true);
    }

    public async clearOutput(): Promise<void> {
        this.nbClearCalls += 1;
    }
}

/** Speech/silence script: one voiced run, one gap, one voiced run, one gap. */
export const TWO_RUN_SCRIPT = (voiceWindows: number, gapWindows: number): number[] => {
    const voice = Array.from({ length: voiceWindows }, () => VOICE_PROBABILITY);
    const silence = Array.from({ length: gapWindows }, () => SILENCE_PROBABILITY);

    return [...voice, ...silence, ...voice, ...silence];
};
