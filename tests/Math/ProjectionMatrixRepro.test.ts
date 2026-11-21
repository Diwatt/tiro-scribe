import { Container } from '@/Core/Container';
import { Cryptography } from '@/Security';
import { ProjectionMatrixFactory } from '@/Math/ProjectionMatrixFactory';
import { BiocodeFactory } from '@/InferenceModel/SpeakerRecognition';
import { SpeakerVector } from '@/InferenceModel/SpeakerRecognition';

/**
 * Reproduction of the device diarization self-match failure: the same master
 * key, the same speaker vector, the matrix re-created exactly like
 * EncounterTranscribe.diarizeLast recreates it (embeddingDim=512).
 */
describe('ProjectionMatrix determinism (diarization self-match repro)', () => {
    const MASTER_KEY = 'a'.repeat(64);

    const buildSpeakerVector = (): SpeakerVector => {
        const vector: number[] = [];
        for (let index = 0; index < 512; index += 1) {
            vector.push(Math.sin(index * 0.1) * 0.5 + (index % 7) * 0.01);
        }

        return new SpeakerVector(vector, 1);
    };

    it('matches a biocode re-projected with the re-created matrix at ~1', () => {
        const crypto = Container.get(Cryptography);
        const factory = new ProjectionMatrixFactory(crypto);
        const biocodeFactory = new BiocodeFactory();
        const speakerVector = buildSpeakerVector();

        const enrollMatrix = factory.create(MASTER_KEY, speakerVector.vector.length);
        const enrollBiocode = biocodeFactory.create(speakerVector, enrollMatrix);

        const reloadedMatrix = factory.create(MASTER_KEY, 512);
        const replayBiocode = new BiocodeFactory().create(speakerVector, reloadedMatrix);

        const similarity = replayBiocode.getSimilarityTo(enrollBiocode);
        expect(similarity).toBeGreaterThan(0.999);
    });
});
