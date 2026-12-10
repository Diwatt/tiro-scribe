import { SpeakerLabeledPhrase } from '../../../src/Pipeline/Diarize/Value/SpeakerLabeledPhrase';
import { VoiceLabel } from '../../../src/Pipeline/Diarize/Value/VoiceLabel';

describe('SpeakerLabeledPhrase', () => {
    it('carries no raw Ward margin until one is measured', () => {
        expect(new SpeakerLabeledPhrase(0, 1_000, VoiceLabel.PATIENT, 0.8, 1, 10_000).wardMargin).toBe(0);
    });

    it('withDeducedSpeaker moves the label and the confidence only', () => {
        const measured = new SpeakerLabeledPhrase(0, 1_000, VoiceLabel.PATIENT, 0.8, 1, 10_000, 0.2);

        const deduced = measured.withDeducedSpeaker(VoiceLabel.THERAPIST, 0.3);

        expect(deduced.speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(deduced.confidence).toBe(0.3);
        expect(deduced.startMs).toBe(0);
        expect(deduced.endMs).toBe(1_000);
        expect(deduced.similarity).toBe(0.8);
        expect(deduced.voiceprintMs).toBe(10_000);
    });

    it('withDeducedSpeaker drops the measured Ward margin with the measured label', () => {
        const measured = new SpeakerLabeledPhrase(0, 1_000, VoiceLabel.PATIENT, 0.8, 1, 10_000, 0.2);

        expect(measured.withDeducedSpeaker(VoiceLabel.THERAPIST, 0.3).wardMargin).toBe(0);
    });
});
