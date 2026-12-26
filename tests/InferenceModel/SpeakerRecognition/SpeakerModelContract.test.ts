import { SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';

describe('SpeakerModelContract', () => {
    it('accepts a biocode stamped with the active speaker model version', () => {
        expect(SpeakerModelContract.isCompatible(SpeakerModelContract.MODEL_VERSION)).toBe(true);
    });

    it('rejects a biocode measured by another speaker model generation', () => {
        expect(SpeakerModelContract.isCompatible('speaker-campp@1.1.0')).toBe(false);
    });

    it('rejects a legacy biocode never stamped with a version', () => {
        expect(SpeakerModelContract.isCompatible('')).toBe(false);
    });
});
