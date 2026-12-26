import { PipelineException } from '@/Exception';
import { VadProbabilityTrack } from '../../../src/Pipeline/Cut/Value/VadProbabilityTrack';

describe('VadProbabilityTrack', () => {
    it('round-trips the float32 probabilities through the persisted base64 form', () => {
        const probabilities = Float32Array.from([0.1, 0.35, 0.5, 0.9, 0.25, 1]);
        const track = new VadProbabilityTrack(probabilities);

        const restored = VadProbabilityTrack.fromBase64(track.toBase64());

        expect(restored.getNbFrames()).toBe(probabilities.length);
        for (let frameIndex = 0; frameIndex < probabilities.length; frameIndex += 1) {
            expect(restored.getFrameProbability(frameIndex)).toBe(probabilities[frameIndex]);
        }
    });

    it('round-trips an empty track and every base64 padding length', () => {
        for (const nbFrames of [0, 1, 2, 3, 4]) {
            const track = new VadProbabilityTrack(Float32Array.from({ length: nbFrames }, (_, index) => index / 10));

            expect(VadProbabilityTrack.fromBase64(track.toBase64()).getNbFrames()).toBe(nbFrames);
        }
    });

    it('returns the probability of a valid frame and rejects an out-of-range frame', () => {
        const track = new VadProbabilityTrack(Float32Array.from([0.25, 0.75]));

        expect(track.getFrameProbability(1)).toBeCloseTo(0.75, 6);
        expect(() => track.getFrameProbability(-1)).toThrow(PipelineException);
        expect(() => track.getFrameProbability(2)).toThrow(PipelineException);
        expect(() => track.getFrameProbability(1.5)).toThrow(PipelineException);
    });

    it('decodes little-endian float32 bytes', () => {
        const bytes = new Uint8Array(8);
        const view = new DataView(bytes.buffer);
        view.setFloat32(0, 0.5, true);
        view.setFloat32(4, 0.25, true);

        const track = VadProbabilityTrack.fromLittleEndianBytes(bytes);

        expect(Array.from(track.probabilities)).toEqual(Array.from(Float32Array.from([0.5, 0.25])));
    });

    it('rejects a byte length that is not a float32 multiple', () => {
        expect(() => VadProbabilityTrack.fromLittleEndianBytes(new Uint8Array(3))).toThrow(PipelineException);
    });

    it('rejects malformed base64 payloads', () => {
        expect(() => VadProbabilityTrack.fromBase64('AAA')).toThrow(PipelineException);
        expect(() => VadProbabilityTrack.fromBase64('AA=A')).toThrow(PipelineException);
        expect(() => VadProbabilityTrack.fromBase64('AA==AA==')).toThrow(PipelineException);
        expect(() => VadProbabilityTrack.fromBase64('!!!!')).toThrow(PipelineException);
    });
});
