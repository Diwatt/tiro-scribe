import { MeasuredSpeechEvidence } from '@/Entity/MeasuredSpeechEvidence';
import { SpeechTurn } from '@/Entity/SpeechTurn';

describe(SpeechTurn, () => {
    it('carries no evidence on a pre-diarization turn', () => {
        const turn = new SpeechTurn('t1', 0, 1_000, 'bonjour', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 0.9);

        expect(turn.speakerConfidence).toBeNull();
        expect(turn.speakerEvidence).toBeNull();
    });

    it('moves the speaker label, the confidence and the evidence through withAttribution', () => {
        const source = new SpeechTurn('t1', 0, 1_000, 'bonjour', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 0.9, 'fr', null, 3);
        const evidence = new MeasuredSpeechEvidence(0.6, 0.7, 0.12);

        const attributed = SpeechTurn.withAttribution(source, 'patient', 0.42, evidence);

        expect(attributed.speakerLabel).toBe('patient');
        expect(attributed.speakerConfidence).toBe(0.42);
        expect(attributed.speakerEvidence).toBe(evidence);
        expect(attributed.id).toBe('t1');
        expect(attributed.text).toBe('bonjour');
        expect(attributed.segmentIndex).toBe(3);
    });

    it('keeps the diarized label aside through withArbitratedSpeaker', () => {
        const diarized = new SpeechTurn('t1', 0, 1_000, 'bonjour', 'patient', 0.9, 'fr', 0.8, 1);

        const arbitrated = SpeechTurn.withArbitratedSpeaker(diarized, SpeechTurn.THERAPIST_SPEAKER_LABEL);

        expect(arbitrated.speakerLabel).toBe(SpeechTurn.THERAPIST_SPEAKER_LABEL);
        expect(arbitrated.diarizedSpeakerLabel).toBe('patient');
        expect(arbitrated.speakerConfidence).toBe(0.8);
    });

    it('restores the diarized label through withoutArbitration', () => {
        const diarized = new SpeechTurn('t1', 0, 1_000, 'bonjour', 'patient', 0.9, 'fr', 0.8, 1);

        const restored = SpeechTurn.withoutArbitration(
            SpeechTurn.withArbitratedSpeaker(diarized, SpeechTurn.THERAPIST_SPEAKER_LABEL),
        );

        expect(restored.speakerLabel).toBe('patient');
        expect(restored.diarizedSpeakerLabel).toBeNull();
        expect(restored.speakerConfidence).toBe(0.8);
    });

    it('splits a turn into two halves that concatenate back to its exact text', () => {
        const parent = new SpeechTurn('t1', 0, 1_000, 'Bonjour comment ', 'patient', 0.9, 'fr', 0.8, 1);

        const halves = SpeechTurn.split(parent, 400, 'Bonjour comment ', 'allez-vous', 'therapist', 'patient');

        expect(halves.first.startTime).toBe(0);
        expect(halves.first.endTime).toBe(400);
        expect(halves.second.startTime).toBe(400);
        expect(halves.second.endTime).toBe(1_000);
        expect(halves.first.text + halves.second.text).toBe('Bonjour comment allez-vous');
        expect(halves.first.speakerLabel).toBe('therapist');
        expect(halves.second.speakerLabel).toBe('patient');
    });

    it('restores the parent from its two halves', () => {
        const parent = new SpeechTurn('t1', 0, 1_000, 'Bonjour comment ', 'patient', 0.9, 'fr', 0.8, 1);
        const halves = SpeechTurn.split(parent, 400, 'Bonjour comment ', 'allez-vous', 'therapist', 'patient');

        const restored = SpeechTurn.restoreFromSplit([halves.second, halves.first]);

        expect(restored.id).toBe('t1');
        expect(restored.text).toBe('Bonjour comment allez-vous');
        expect(restored.speakerLabel).toBe('patient');
        expect(restored.startTime).toBe(0);
        expect(restored.endTime).toBe(1_000);
        expect(restored.arbitrationParentId).toBeNull();
    });

    it('clears the label and the evidence through withoutAttribution', () => {
        const attributed = new SpeechTurn(
            't1',
            0,
            1_000,
            'bonjour',
            'patient',
            0.9,
            'fr',
            0.8,
            1,
            new MeasuredSpeechEvidence(0.6, 0.7, 0.12),
        );

        const cleared = SpeechTurn.withoutAttribution(attributed);

        expect(cleared.speakerLabel).toBe(SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
        expect(cleared.speakerConfidence).toBeNull();
        expect(cleared.speakerEvidence).toBeNull();
        expect(cleared.text).toBe('bonjour');
    });
});
