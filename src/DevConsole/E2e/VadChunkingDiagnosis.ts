import { WhisperTranscriber } from '@/InferenceModel/Asr';
import type { Vad } from '@/InferenceModel/Vad';
import type { PcmSampleConverter } from '@/Math';
import type { CutPhrase } from '@/Pipeline';
import { AudioCutter, AudioCutterPolicy, VadWindowFramer } from '@/Pipeline';
import { AssertionResult } from './AssertionResult';

/**
 * Runs the exact production cutting stack (VadWindowFramer + Silero VAD +
 * AudioCutter) over the fixture PCM twice - once as a single continuous chunk,
 * once in chunks the size of the decrypted blocks the pipeline really reads -
 * so a cut that depends on chunk boundaries shows up before the
 * golden-reference oracle is trusted. Both passes must close identical phrase
 * bounds: the framer carries leftovers across chunks, so the caller's
 * chunking must not move a boundary.
 */
export class VadChunkingDiagnosis {
    /** Plaintext size of one sealed block of the encrypted recording (native EncryptionStream). */
    public static readonly DECRYPTED_CHUNK_BYTES = 16_384;

    public constructor(private readonly sampleConverter: PcmSampleConverter) {}

    public async cutWithOneChunk(vad: Vad, fixturePcm: Uint8Array): Promise<readonly CutPhrase[]> {
        return this.cutPhraseBounds(vad, [fixturePcm]);
    }

    public async cutWithDecryptedChunks(vad: Vad, fixturePcm: Uint8Array): Promise<readonly CutPhrase[]> {
        return this.cutPhraseBounds(vad, VadChunkingDiagnosis.splitIntoDecryptedChunks(fixturePcm));
    }

    public evaluate(continuous: readonly CutPhrase[], chunked: readonly CutPhrase[]): AssertionResult[] {
        const continuousBounds = VadChunkingDiagnosis.boundsOf(continuous);
        const chunkedBounds = VadChunkingDiagnosis.boundsOf(chunked);

        return [
            new AssertionResult(
                'nbCutPhrases',
                continuousBounds.length === chunkedBounds.length,
                `continuous ${continuousBounds.length} phrases, chunked ${chunkedBounds.length} phrases`,
            ),
            new AssertionResult(
                'cutPhraseBounds',
                VadChunkingDiagnosis.isBoundsIdentical(continuousBounds, chunkedBounds),
                `continuous [${continuousBounds.join(', ')}], chunked [${chunkedBounds.join(', ')}]`,
            ),
        ];
    }

    private async cutPhraseBounds(vad: Vad, chunks: readonly Uint8Array[]): Promise<readonly CutPhrase[]> {
        const config = vad.getConfig();
        vad.reset();
        const framer = new VadWindowFramer(config.windowSamples);
        const cutter = AudioCutter.createForVadConfig(config, AudioCutterPolicy.createForAsr(WhisperTranscriber.WINDOW_MS));
        const phrases: CutPhrase[] = [];

        for (const chunk of chunks) {
            const samples = this.sampleConverter.int16ToFloat32(this.sampleConverter.bytesToInt16(chunk));
            for (const window of framer.frame(samples)) {
                const speechProbability = await vad.run(window);
                const phrase = cutter.cut(window, speechProbability);
                if (phrase !== null) {
                    phrases.push(phrase);
                }
            }
        }
        const openPhrase = cutter.flushOpenPhrase();
        if (openPhrase !== null) {
            phrases.push(openPhrase);
        }

        return phrases;
    }

    private static splitIntoDecryptedChunks(pcm: Uint8Array): Uint8Array[] {
        const chunks: Uint8Array[] = [];
        for (let offset = 0; offset < pcm.length; offset += VadChunkingDiagnosis.DECRYPTED_CHUNK_BYTES) {
            chunks.push(pcm.slice(offset, offset + VadChunkingDiagnosis.DECRYPTED_CHUNK_BYTES));
        }

        return chunks;
    }

    private static boundsOf(phrases: readonly CutPhrase[]): string[] {
        return phrases.map((phrase) => `${phrase.startMs}-${phrase.endMs}`);
    }

    private static isBoundsIdentical(left: readonly string[], right: readonly string[]): boolean {
        return left.length === right.length && left.every((bound, index) => bound === right[index]);
    }
}
