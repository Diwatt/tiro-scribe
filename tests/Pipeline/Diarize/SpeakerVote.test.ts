import { TimedText } from '@/InferenceModel/Asr';
import { SpeakerVote } from '../../../src/Pipeline/Diarize/SpeakerVote';
import { SpeakerLabeledPhrase } from '../../../src/Pipeline/Diarize/Value/SpeakerLabeledPhrase';
import { VoiceLabel } from '../../../src/Pipeline/Diarize/Value/VoiceLabel';

const job = (startMs: number, endMs: number): TimedText => new TimedText(startMs, endMs, 'texte');

const phraseSpeaker = (startMs: number, endMs: number, label: string, confidence = 1, wardMargin = 0) =>
    new SpeakerLabeledPhrase(startMs, endMs, label, 0.8, confidence, 10_000, wardMargin);

describe('SpeakerVote', () => {
    it('returns no majority without an overlapping phrase', () => {
        const vote = new SpeakerVote();
        vote.add(phraseSpeaker(10_000, 20_000, VoiceLabel.PATIENT), job(0, 1_000));

        expect(vote.getMajority()).toBeNull();
    });

    it('gives the majority to the longest overlapped label', () => {
        const vote = new SpeakerVote();
        vote.add(phraseSpeaker(0, 4_000, VoiceLabel.THERAPIST), job(0, 6_000));
        vote.add(phraseSpeaker(4_000, 6_000, VoiceLabel.PATIENT), job(0, 6_000));

        const majority = vote.getMajority();

        expect(majority?.speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(majority?.getConfidence()).toBeCloseTo(4_000 / 6_000, 5);
    });

    it('leans patient on an exact overlap tie', () => {
        const vote = new SpeakerVote();
        vote.add(phraseSpeaker(0, 3_000, VoiceLabel.THERAPIST), job(0, 6_000));
        vote.add(phraseSpeaker(3_000, 6_000, VoiceLabel.PATIENT), job(0, 6_000));

        expect(vote.getMajority()?.speakerLabel).toBe(VoiceLabel.PATIENT);
    });

    it('runs the purity over the covered span, never over the raw job bounds', () => {
        const vote = new SpeakerVote();
        vote.add(phraseSpeaker(0, 1_000, VoiceLabel.THERAPIST), job(0, 2_500));
        vote.add(phraseSpeaker(1_500, 2_500, VoiceLabel.THERAPIST), job(0, 2_500));

        const majority = vote.getMajority();

        expect(majority?.purity).toBe(1);
        expect(majority?.getConfidence()).toBe(1);
    });

    it('carries the reliability and the weighted Ward margin separately', () => {
        const vote = new SpeakerVote();
        vote.add(phraseSpeaker(0, 1_000, VoiceLabel.PATIENT, 1, 0.2), job(0, 2_000));
        vote.add(phraseSpeaker(1_000, 2_000, VoiceLabel.PATIENT, 0.8, 0.4), job(0, 2_000));

        const majority = vote.getMajority();

        expect(majority?.reliability).toBeCloseTo(0.9, 5);
        expect(majority?.wardMargin).toBeCloseTo(0.3, 5);
        expect(majority?.getConfidence()).toBeCloseTo(0.9, 5);
    });
});
