import { VectorLengthMismatchException } from '@/Exception';
import { ProjectionMatrix } from '@/Math';
import { Biocode } from '@/InferenceModel/SpeakerRecognition/Biocode';
import { SpeakerVector } from '@/InferenceModel/SpeakerRecognition/SpeakerVector';

describe('Biocode', () => {
    it('hands back its identity only through its getters', () => {
        const vector = [0.1, 0.2, 0.3, 0.4, 0.5];
        const confidence = 0.95;

        const biocode = new Biocode(vector, confidence);

        expect(biocode.getVector()).toEqual(vector);
        expect(biocode.getConfidence()).toBe(confidence);
    });

    it('of wraps the raw speaker vector of the therapist', () => {
        const speakerVector = new SpeakerVector([0.1, 0.2, 0.3, 0.4, 0.5], 0.95);

        const biocode = Biocode.of(speakerVector);

        expect(biocode.getVector()).toEqual(speakerVector.vector);
        expect(biocode.getConfidence()).toBe(speakerVector.confidence);
    });

    it('of copies the speaker vector (the biocode owns its vector)', () => {
        const speakerVector = new SpeakerVector([0.1, 0.2, 0.3], 0.95);
        const biocode = Biocode.of(speakerVector);

        speakerVector.vector[0] = 9;

        expect(biocode.getVector()[0]).toBe(0.1);
    });

    it('forPatient rotates the centroid through the given projection', () => {
        const rotation = new ProjectionMatrix(new Float32Array([1, -1, 1, 1, -1, 1, -1, -1]));
        const centroid = [1, 0, 0, 0, 0, 0, 0, 0];

        const biocode = Biocode.forPatient(centroid, rotation, 0.8);

        expect(biocode.getVector()).toEqual(rotation.rotate(centroid));
        expect(biocode.getConfidence()).toBe(0.8);
    });

    it('forPatient hands back a unit-length biocode', () => {
        const rotation = new ProjectionMatrix(new Float32Array(8).fill(1));
        const centroid = [1, 0, 0, 0, 0, 0, 0, 0];

        const biocode = Biocode.forPatient(centroid, rotation, 0.8);

        const norm = Math.sqrt(biocode.getVector().reduce((sum, value) => sum + value * value, 0));
        expect(norm).toBeCloseTo(1, 12);
    });

    it('calculates similarity correctly', () => {
        const biocode1 = new Biocode([1, 0, 0], 0.9);
        const biocode2 = new Biocode([1, 0, 0], 0.9);

        expect(biocode1.getSimilarityTo(biocode2)).toBeCloseTo(1.0, 5);
    });

    it('handles orthogonal vectors', () => {
        const biocode1 = new Biocode([1, 0, 0], 0.9);
        const biocode2 = new Biocode([0, 1, 0], 0.9);

        expect(biocode1.getSimilarityTo(biocode2)).toBeCloseTo(0.0, 5);
    });

    it('throws VectorLengthMismatchException for vector length mismatch', () => {
        const biocode1 = new Biocode([1, 0, 0], 0.9);
        const biocode2 = new Biocode([1, 0], 0.9);

        expect(() => biocode1.getSimilarityTo(biocode2)).toThrow(VectorLengthMismatchException);
    });

    it('handles zero magnitude vectors', () => {
        const biocode1 = new Biocode([0, 0, 0], 0.9);
        const biocode2 = new Biocode([1, 0, 0], 0.9);

        expect(biocode1.getSimilarityTo(biocode2)).toBe(0);
    });
});
