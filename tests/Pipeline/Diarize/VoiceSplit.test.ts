import { DiarizationPolicy } from '../../../src/Pipeline/Diarize/DiarizationPolicy';
import { VoiceSplit } from '../../../src/Pipeline/Diarize/VoiceSplit';

const THERAPIST_VOICE = [1, 0, 0, 0];
const PATIENT_VOICE = [0, 1, 0, 0];
const LONG_PHRASE_MS = 5000;

describe('VoiceSplit', () => {
    it('splits two distinct voices into two voices', () => {
        const split = VoiceSplit.determine(
            [THERAPIST_VOICE, THERAPIST_VOICE, PATIENT_VOICE, PATIENT_VOICE],
            [LONG_PHRASE_MS, LONG_PHRASE_MS, LONG_PHRASE_MS, LONG_PHRASE_MS],
            DiarizationPolicy.create(),
        );

        expect(split.isSingleVoice).toBe(false);
        expect(split.centroids.length).toBe(2);
        const therapistVoice = split.assignments[0].voiceIndex;
        const patientVoice = split.assignments[2].voiceIndex;
        expect(split.assignments[1].voiceIndex).toBe(therapistVoice);
        expect(split.assignments[3].voiceIndex).toBe(patientVoice);
        expect(therapistVoice).not.toBe(patientVoice);
        // a clean win saturates the margin confidence
        expect(split.assignments[0].confidence).toBe(1);
        expect(split.isConfident(0)).toBe(true);
    });

    it('keeps a therapist-only session as one group with full confidence', () => {
        const split = VoiceSplit.determine(
            [THERAPIST_VOICE, THERAPIST_VOICE, THERAPIST_VOICE],
            [LONG_PHRASE_MS, LONG_PHRASE_MS, LONG_PHRASE_MS],
            DiarizationPolicy.create(),
        );

        expect(split.isSingleVoice).toBe(true);
        expect(split.centroids.length).toBe(1);
        for (let index = 0; index < 3; index += 1) {
            expect(split.assignments[index].voiceIndex).toBe(0);
            expect(split.assignments[index].confidence).toBe(1);
            expect(split.isConfident(index)).toBe(true);
        }
    });

    it('keeps a patient-only session as one group too', () => {
        const split = VoiceSplit.determine(
            [PATIENT_VOICE, PATIENT_VOICE, PATIENT_VOICE],
            [LONG_PHRASE_MS, LONG_PHRASE_MS, LONG_PHRASE_MS],
            DiarizationPolicy.create(),
        );

        expect(split.isSingleVoice).toBe(true);
        for (let index = 0; index < 3; index += 1) {
            expect(split.assignments[index].voiceIndex).toBe(0);
            expect(split.assignments[index].confidence).toBe(1);
        }
    });

    it('lands an equidistant phrase in the gray band at the 0.5 floor', () => {
        // the mid voice never seeds a voice (its voiceprint is too short), so
        // the centroids stay on the two poles and the margin stays zero: a long
        // toss-up phrase would drag its own centroid instead
        const midVoice = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
        const split = VoiceSplit.determine(
            [THERAPIST_VOICE, THERAPIST_VOICE, PATIENT_VOICE, PATIENT_VOICE, midVoice],
            [LONG_PHRASE_MS, LONG_PHRASE_MS, LONG_PHRASE_MS, LONG_PHRASE_MS, 400],
            DiarizationPolicy.create(),
        );

        expect(split.isSingleVoice).toBe(false);
        const assignment = split.assignments[4];
        expect(assignment.confidence).toBe(0.5);
        expect(split.isConfident(4)).toBe(false);
    });

    it('gives a long mid voice a weak win instead of a full-margin one', () => {
        const midVoice = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
        const split = VoiceSplit.determine(
            [THERAPIST_VOICE, PATIENT_VOICE, midVoice],
            [LONG_PHRASE_MS, LONG_PHRASE_MS, LONG_PHRASE_MS],
            DiarizationPolicy.create(),
        );

        expect(split.isConfident(0)).toBe(true);
        expect(split.isConfident(1)).toBe(true);
        // the mid phrase joins a voice whose centroid drifted toward it, so
        // its margin never collapses to the gray band - but it stays a weak
        // win, far from the saturating margins of the pole phrases
        expect(split.assignments[2].confidence).toBeLessThan(1);
        expect(split.assignments[0].confidence).toBe(1);
    });

    it('carries the policy the split was determined with', () => {
        const policy = DiarizationPolicy.create();
        const split = VoiceSplit.determine(
            [THERAPIST_VOICE, PATIENT_VOICE],
            [LONG_PHRASE_MS, LONG_PHRASE_MS],
            policy,
        );

        expect(split.policy).toBe(policy);
    });

    it('gates the confidence through the policy the caller passed', () => {
        const strictPolicy = DiarizationPolicy.create();
        const gate = new DiarizationPolicy(
            strictPolicy.confidenceMarginScale,
            strictPolicy.deducedConfidence,
            strictPolicy.minPhraseMs,
            strictPolicy.monoSpeakerAbove,
            1.1,
            strictPolicy.therapistNamingFloor,
        );
        const split = VoiceSplit.determine(
            [THERAPIST_VOICE, PATIENT_VOICE],
            [LONG_PHRASE_MS, LONG_PHRASE_MS],
            gate,
        );

        // the split itself is unchanged, only the gate moves
        expect(split.isSingleVoice).toBe(false);
        expect(split.assignments[0].confidence).toBe(1);
        expect(split.isConfident(0)).toBe(false);
    });

    it('normalizes the mean the patient fingerprint is built from', () => {
        const mean = VoiceSplit.normalizedMeanOf([
            [1, 0, 0, 0],
            [0.6, 0.8, 0, 0],
        ]);
        if (mean === null) {
            fail('two non-empty vectors always have a normalized mean');
        }
        const norm = Math.sqrt(mean.reduce((sum, value) => sum + value * value, 0));

        expect(norm).toBeCloseTo(1, 12);
        expect(mean[0]).toBeCloseTo(0.8 / Math.sqrt(0.8), 12);
        expect(mean[1]).toBeCloseTo(0.4 / Math.sqrt(0.8), 12);
        expect(mean[2]).toBe(0);
        expect(mean[3]).toBe(0);
    });
});
