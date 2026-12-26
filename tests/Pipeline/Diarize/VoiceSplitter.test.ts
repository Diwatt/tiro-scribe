import { DiarizationCalibration } from '../../../src/Pipeline/Diarize/Value/DiarizationCalibration';
import { PhraseVoiceprint } from '../../../src/Pipeline/Diarize/Value/PhraseVoiceprint';
import { VoiceSplitter } from '../../../src/Pipeline/Diarize/VoiceSplitter';
import { TwoVoiceClusterer } from '../../../src/Pipeline/Diarize/TwoVoiceClusterer';

const THERAPIST_VOICE = [1, 0, 0, 0];
const PATIENT_VOICE = [0, 1, 0, 0];
const LONG_PHRASE_MS = 5000;

const normalize = (vector: number[]): number[] => {
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));

    return vector.map((value) => value / norm);
};
const THERAPIST_JITTERED_VOICES = [
    normalize([1, 0.05, 0, 0, 0, 0]),
    normalize([0.95, 0.12, 0, 0, 0, 0]),
    normalize([1.05, -0.08, 0, 0, 0, 0]),
];
const PATIENT_JITTERED_VOICES = [
    normalize([0.08, 1, 0, 0, 0, 0]),
    normalize([0.14, 0.95, 0, 0, 0, 0]),
    normalize([-0.06, 1.04, 0, 0, 0, 0]),
];
const OUTLIER_VOICE_HIGH = [0, 0, 1, 0, 0, 0];
const OUTLIER_VOICE_LOW = [0, 0, -1, 0, 0, 0];

const voiceprint = (vector: number[], voicedMs = LONG_PHRASE_MS, spanMs = LONG_PHRASE_MS): PhraseVoiceprint =>
    new PhraseVoiceprint(0, spanMs, spanMs, voicedMs, normalize(vector));

describe('VoiceSplitter', () => {
    it('splits two distinct voices into two voices', () => {
        const split = VoiceSplitter.split(
            [voiceprint(THERAPIST_VOICE), voiceprint(THERAPIST_VOICE), voiceprint(PATIENT_VOICE), voiceprint(PATIENT_VOICE)],
            DiarizationCalibration.calibrated(),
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
        const split = VoiceSplitter.split(
            [voiceprint(THERAPIST_VOICE), voiceprint(THERAPIST_VOICE), voiceprint(THERAPIST_VOICE)],
            DiarizationCalibration.calibrated(),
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
        const split = VoiceSplitter.split(
            [voiceprint(PATIENT_VOICE), voiceprint(PATIENT_VOICE), voiceprint(PATIENT_VOICE)],
            DiarizationCalibration.calibrated(),
        );

        expect(split.isSingleVoice).toBe(true);
        for (let index = 0; index < 3; index += 1) {
            expect(split.assignments[index].voiceIndex).toBe(0);
            expect(split.assignments[index].confidence).toBe(1);
        }
    });

    it('lands an equidistant phrase in the gray band at the 0.5 floor', () => {
        // the mid voice never shapes a voice (its voiced speech is too short),
        // so the centroids stay on the two poles and the margin stays zero: a
        // long toss-up phrase would drag its own centroid instead
        const midVoice = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
        const split = VoiceSplitter.split(
            [
                voiceprint(THERAPIST_VOICE),
                voiceprint(THERAPIST_VOICE),
                voiceprint(PATIENT_VOICE),
                voiceprint(PATIENT_VOICE),
                voiceprint(midVoice, 400),
            ],
            DiarizationCalibration.calibrated(),
        );

        expect(split.isSingleVoice).toBe(false);
        const assignment = split.assignments[4];
        expect(assignment.confidence).toBe(0.5);
        expect(split.isConfident(4)).toBe(false);
    });

    it('gives a long mid voice a weak win instead of a full-margin one', () => {
        const midVoice = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
        const split = VoiceSplitter.split(
            [voiceprint(THERAPIST_VOICE), voiceprint(PATIENT_VOICE), voiceprint(midVoice)],
            DiarizationCalibration.calibrated(),
        );

        expect(split.isConfident(0)).toBe(true);
        expect(split.isConfident(1)).toBe(true);
        // the mid phrase joins a voice whose centroid drifted toward it, so
        // its margin never collapses to the gray band - but it stays a weak
        // win, far from the saturating margins of the pole phrases
        expect(split.assignments[2].confidence).toBeLessThan(1);
        expect(split.assignments[0].confidence).toBe(1);
    });

    it('carries the calibration the split was determined with', () => {
        const calibration = DiarizationCalibration.calibrated();
        const split = VoiceSplitter.split([voiceprint(THERAPIST_VOICE), voiceprint(PATIENT_VOICE)], calibration);

        expect(split.calibration).toBe(calibration);
    });

    it('gates the confidence through the calibration the caller passed', () => {
        const strictCalibration = DiarizationCalibration.calibrated();
        const gate = new DiarizationCalibration(
            strictCalibration.confidenceMarginScale,
            strictCalibration.deducedConfidence,
            strictCalibration.minPhraseMs,
            strictCalibration.monoSpeakerAbove,
            1.1,
            strictCalibration.therapistNamingFloor,
            strictCalibration.therapistNamingMargin,
            strictCalibration.medianWindowPhrases,
        );
        const split = VoiceSplitter.split([voiceprint(THERAPIST_VOICE), voiceprint(PATIENT_VOICE)], gate);

        // the split itself is unchanged, only the gate moves
        expect(split.isSingleVoice).toBe(false);
        expect(split.assignments[0].confidence).toBe(1);
        expect(split.isConfident(0)).toBe(false);
    });

    it('normalizes the mean the patient fingerprint is built from', () => {
        const mean = VoiceSplitter.getNormalizedMeanOf([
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

    it('repairs an isolated flip and preserves a genuine two-phrase run', () => {
        expect(TwoVoiceClusterer.getSmoothedSidesOf([0, 1, 0], 3)).toEqual([0, 0, 0]);
        expect(TwoVoiceClusterer.getSmoothedSidesOf([0, 1, 1, 0], 3)).toEqual([0, 1, 1, 0]);
        expect(TwoVoiceClusterer.getSmoothedSidesOf([1, 0, 1, 1, 0], 3)).toEqual([1, 1, 1, 1, 0]);
        expect(TwoVoiceClusterer.getSmoothedSidesOf([0, 0, 0], 3)).toEqual([0, 0, 0]);
    });

    it('splits two jittered voices even when outlier phrases sit farther apart than the voices', () => {
        // regression from the offline bench of 01/12/2026: a two-means seeded
        // with the most distant phrases latched onto energy-cut outliers and
        // split the encounter into outliers versus everyone - the clustering follows the
        // dense groups instead
        const vectors = [
            ...THERAPIST_JITTERED_VOICES,
            ...PATIENT_JITTERED_VOICES,
            OUTLIER_VOICE_HIGH,
            OUTLIER_VOICE_LOW,
        ];
        const split = VoiceSplitter.split(vectors.map((vector) => voiceprint(vector)), DiarizationCalibration.calibrated());

        expect(split.isSingleVoice).toBe(false);
        const therapistVoice = split.assignments[0].voiceIndex;
        const patientVoice = split.assignments[3].voiceIndex;
        expect(therapistVoice).not.toBe(patientVoice);
        expect(split.assignments[1].voiceIndex).toBe(therapistVoice);
        expect(split.assignments[2].voiceIndex).toBe(therapistVoice);
        expect(split.assignments[4].voiceIndex).toBe(patientVoice);
        expect(split.assignments[5].voiceIndex).toBe(patientVoice);
    });

    it('keeps a genuine patient phrase opening the encounter despite the majority vote', () => {
        // an isolated flip in the middle is repaired (see getSmoothedSidesOf), but
        // a real voice at the stream edge survives: its truncated window ties
        // and keeps the phrase's own side - the patient often opens alone
        const split = VoiceSplitter.split(
            [
                voiceprint(PATIENT_VOICE),
                voiceprint(THERAPIST_VOICE),
                voiceprint(THERAPIST_VOICE),
                voiceprint(THERAPIST_VOICE),
                voiceprint(THERAPIST_VOICE),
            ],
            DiarizationCalibration.calibrated(),
        );

        expect(split.isSingleVoice).toBe(false);
        const therapistVoice = split.assignments[1].voiceIndex;
        expect(split.assignments[0].voiceIndex).not.toBe(therapistVoice);
        expect(split.assignments[2].voiceIndex).toBe(therapistVoice);
        expect(split.assignments[3].voiceIndex).toBe(therapistVoice);
        expect(split.assignments[4].voiceIndex).toBe(therapistVoice);
    });

    it('trusts a thin but real margin since the 04/12 scale (0.044 clears the doubt mark)', () => {
        // a phrase excluded from the clustering shaping (400ms of voiced speech)
        // still carries its measured margin: normalize([1, 0.94, 0, 0]) sits
        // at cos 0.7286 of the therapist centroid and 0.6849 of the patient
        // one - margin 0.0437, confidence sigmoid(74 × 0.0437) ≈ 0.962. The
        // previous scale 40 left it at ≈ 0.852, i.e. gray band
        const nearTherapistVoice = normalize([1, 0.94, 0, 0]);
        const split = VoiceSplitter.split(
            [
                voiceprint(THERAPIST_VOICE),
                voiceprint(THERAPIST_VOICE),
                voiceprint(PATIENT_VOICE),
                voiceprint(PATIENT_VOICE),
                voiceprint(nearTherapistVoice, 400),
            ],
            DiarizationCalibration.calibrated(),
        );

        expect(split.isSingleVoice).toBe(false);
        expect(split.assignments[4].confidence).toBeCloseTo(0.962, 2);
        expect(split.isConfident(4)).toBe(true);
        expect(split.assignments[4].voiceIndex).toBe(split.assignments[0].voiceIndex);
    });

    it('excludes a span-only phrase from shaping the split', () => {
        // regression from the offline bench of 02/12/2026: a phrase whose
        // total span clears the floor while its voiced speech does not (an
        // energy cut that landed in a pause) carries a diluted voiceprint -
        // left in the clustering it drags a centroid onto the outliers
        const vectors = [
            ...THERAPIST_JITTERED_VOICES,
            ...PATIENT_JITTERED_VOICES,
            OUTLIER_VOICE_HIGH,
            OUTLIER_VOICE_LOW,
        ];
        const voiceprints = vectors.map((vector, index) =>
            index < 6 ? voiceprint(vector) : new PhraseVoiceprint(0, LONG_PHRASE_MS, LONG_PHRASE_MS, 600, normalize(vector)),
        );
        const split = VoiceSplitter.split(voiceprints, DiarizationCalibration.calibrated());

        expect(split.isSingleVoice).toBe(false);
        const therapistVoice = split.assignments[0].voiceIndex;
        const patientVoice = split.assignments[3].voiceIndex;
        expect(therapistVoice).not.toBe(patientVoice);
        expect(split.assignments[1].voiceIndex).toBe(therapistVoice);
        expect(split.assignments[2].voiceIndex).toBe(therapistVoice);
        expect(split.assignments[4].voiceIndex).toBe(patientVoice);
        expect(split.assignments[5].voiceIndex).toBe(patientVoice);
        // the excluded outlier joins the nearest pole with a thin margin
        // instead of standing as its own voice
        expect(split.assignments[6].confidence).toBeLessThan(split.assignments[0].confidence);
    });
});
