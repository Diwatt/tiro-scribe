import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { MeasuredSpeechEvidence } from '@/Entity/Value/MeasuredSpeechEvidence';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';

describe(SpeechTurn, () => {
    it('carries no evidence on a pre-diarization turn', () => {
        const turn = new SpeechTurn('t1', 0, 1_000, 'bonjour', 0.9);

        expect(turn.speakerLabel).toBe(SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
        expect(turn.speakerConfidence).toBeNull();
        expect(turn.speakerEvidence).toBeNull();
        expect(turn.languageTag).toBeNull();
        expect(turn.segmentIndex).toBe(0);
    });

    it('lays the attribution and the origin out in the flat persisted fields', () => {
        const evidence = new MeasuredSpeechEvidence(0.6, 0.7, 0.12);

        const turn = new SpeechTurn(
            't1',
            0,
            1_000,
            'bonjour',
            0.9,
            new SpeakerAttribution('patient', 0.8, evidence),
            new AsrOrigin('fr', 1),
        );

        expect(turn.speakerLabel).toBe('patient');
        expect(turn.speakerConfidence).toBe(0.8);
        expect(turn.speakerEvidence).toBe(evidence);
        expect(turn.languageTag).toBe('fr');
        expect(turn.segmentIndex).toBe(1);
        expect(Object.keys(turn).sort()).toEqual([
            'confidence',
            'endTime',
            'id',
            'languageTag',
            'segmentIndex',
            'speakerConfidence',
            'speakerEvidence',
            'speakerLabel',
            'startTime',
            'text',
        ]);
    });

    it('moves the speaker label, the confidence and the evidence through withAttribution', () => {
        const source = new SpeechTurn('t1', 0, 1_000, 'bonjour', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 3));
        const evidence = new MeasuredSpeechEvidence(0.6, 0.7, 0.12);

        const attributed = SpeechTurn.withAttribution(source, 'patient', 0.42, evidence);

        expect(attributed.speakerLabel).toBe('patient');
        expect(attributed.speakerConfidence).toBe(0.42);
        expect(attributed.speakerEvidence).toBe(evidence);
        expect(attributed.id).toBe('t1');
        expect(attributed.text).toBe('bonjour');
        expect(attributed.segmentIndex).toBe(3);
    });

    it('clears the label and the evidence through withoutAttribution', () => {
        const attributed = new SpeechTurn(
            't1',
            0,
            1_000,
            'bonjour',
            0.9,
            new SpeakerAttribution('patient', 0.8, new MeasuredSpeechEvidence(0.6, 0.7, 0.12)),
            new AsrOrigin('fr', 1),
        );

        const cleared = SpeechTurn.withoutAttribution(attributed);

        expect(cleared.speakerLabel).toBe(SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
        expect(cleared.speakerConfidence).toBeNull();
        expect(cleared.speakerEvidence).toBeNull();
        expect(cleared.text).toBe('bonjour');
    });
});
