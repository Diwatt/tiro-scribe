import { Buffer } from 'react-native-quick-crypto';
import { PipelineException } from '@/Exception';

/**
 * VadProbabilityTrack - one encounter's Silero speech probabilities, one
 * float32 per VAD frame in stream order, persisted as base64 little-endian
 * float32 text so the diarization replay cuts the same phrases without
 * re-running the model.
 */
export class VadProbabilityTrack {
    public static readonly BYTES_PER_PROBABILITY = 4;

    public constructor(public readonly probabilities: Float32Array) {}

    public static fromBase64(encoded: string): VadProbabilityTrack {
        const decoded = Buffer.from(encoded, 'base64');
        if (decoded.toString('base64') !== encoded) {
            throw new PipelineException('VAD probability track carries invalid base64 text');
        }

        return VadProbabilityTrack.fromLittleEndianBytes(Uint8Array.from(decoded));
    }

    public static fromLittleEndianBytes(bytes: Uint8Array): VadProbabilityTrack {
        if (bytes.byteLength % VadProbabilityTrack.BYTES_PER_PROBABILITY !== 0) {
            throw new PipelineException('VAD probability track must hold little-endian float32 values');
        }
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const probabilities = new Float32Array(bytes.byteLength / VadProbabilityTrack.BYTES_PER_PROBABILITY);
        for (let index = 0; index < probabilities.length; index += 1) {
            probabilities[index] = view.getFloat32(index * VadProbabilityTrack.BYTES_PER_PROBABILITY, true);
        }

        return new VadProbabilityTrack(probabilities);
    }

    public getFrameProbability(frameIndex: number): number {
        if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= this.probabilities.length) {
            throw new PipelineException(
                `VAD probability track holds ${this.probabilities.length} frames, cannot read frame ${frameIndex}`,
            );
        }

        return this.probabilities[frameIndex];
    }

    public getNbFrames(): number {
        return this.probabilities.length;
    }

    public toBase64(): string {
        return Buffer.from(this.toLittleEndianBytes()).toString('base64');
    }

    public toLittleEndianBytes(): Uint8Array {
        const bytes = new Uint8Array(this.probabilities.length * VadProbabilityTrack.BYTES_PER_PROBABILITY);
        const view = new DataView(bytes.buffer);
        for (let index = 0; index < this.probabilities.length; index += 1) {
            view.setFloat32(index * VadProbabilityTrack.BYTES_PER_PROBABILITY, this.probabilities[index], true);
        }

        return bytes;
    }
}
