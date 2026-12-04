import { Biocode } from '@/InferenceModel/SpeakerRecognition';
import { ProjectionMatrixFactory } from '@/Math/ProjectionMatrixFactory';
import { Cryptography } from '@/Security/Cryptography';

/**
 * Reproduction of the device diarization self-match path: the same master
 * key, the same speaker vector, the rotation re-created exactly like
 * TherapistVoiceResolver.findVoiceReference recreates it (embeddingDim=512).
 */
describe('ProjectionMatrix determinism (diarization self-match repro)', () => {
    const MASTER_KEY = 'a'.repeat(64);

    const buildSpeakerVector = (): number[] => {
        const vector: number[] = [];
        for (let index = 0; index < 512; index += 1) {
            vector.push(Math.sin(index * 0.1) * 0.5 + (index % 7) * 0.01);
        }

        return vector;
    };

    it('matches a biocode rotated with the re-created rotation at ~1', () => {
        const factory = new ProjectionMatrixFactory(new Cryptography());
        const speakerVector = buildSpeakerVector();

        const enrollRotation = factory.create(MASTER_KEY, speakerVector.length);
        const enrollBiocode = new Biocode(enrollRotation.rotate(speakerVector), 1);

        const reloadedRotation = new ProjectionMatrixFactory(new Cryptography()).create(MASTER_KEY, 512);
        const replayBiocode = new Biocode(reloadedRotation.rotate(speakerVector), 1);

        const similarity = replayBiocode.getSimilarityTo(enrollBiocode);
        expect(similarity).toBeGreaterThan(0.999);
    });
});
