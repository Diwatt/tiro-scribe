import { DiarizationCalibration } from '../../../src/Pipeline/Diarize/Value/DiarizationCalibration';
import { ShortPhraseLabeller } from '../../../src/Pipeline/Diarize/ShortPhraseLabeller';
import { PhraseAttribution } from '../../../src/Pipeline/Diarize/Value/PhraseAttribution';
import { VoiceLabel } from '../../../src/Pipeline/Diarize/Value/VoiceLabel';

const calibration = DiarizationCalibration.calibrated();

const phraseSpeaker = (
    startMs: number,
    endMs: number,
    label: string,
    voiceprintMs = 10_000,
): PhraseAttribution => new PhraseAttribution(startMs, endMs, label, 0.8, 1, voiceprintMs);

describe('ShortPhraseLabeller', () => {
    it('leaves a phrase long enough for a voiceprint untouched', () => {
        const measured = phraseSpeaker(0, 5_000, VoiceLabel.THERAPIST);

        expect(ShortPhraseLabeller.label([measured], calibration)).toEqual([measured]);
    });

    it('takes the shared label of agreeing neighbours', () => {
        const labeled = ShortPhraseLabeller.label(
            [
                phraseSpeaker(0, 5_000, VoiceLabel.THERAPIST),
                phraseSpeaker(5_000, 5_400, VoiceLabel.PATIENT, 400),
                phraseSpeaker(5_400, 15_000, VoiceLabel.THERAPIST),
            ],
            calibration,
        );

        expect(labeled[1].speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(labeled[1].confidence).toBe(calibration.deducedConfidence);
    });

    it('takes the patient when the neighbours disagree', () => {
        const labeled = ShortPhraseLabeller.label(
            [
                phraseSpeaker(0, 5_000, VoiceLabel.THERAPIST),
                phraseSpeaker(5_000, 5_400, VoiceLabel.PATIENT, 400),
                phraseSpeaker(5_400, 15_000, VoiceLabel.PATIENT),
            ],
            calibration,
        );

        expect(labeled[1].speakerLabel).toBe(VoiceLabel.PATIENT);
    });

    it('takes the label of the next phrase on a short opening phrase', () => {
        const labeled = ShortPhraseLabeller.label(
            [phraseSpeaker(0, 600, VoiceLabel.THERAPIST, 500), phraseSpeaker(600, 10_000, VoiceLabel.PATIENT)],
            calibration,
        );

        expect(labeled[0].speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(labeled[0].confidence).toBe(calibration.deducedConfidence);
    });

    it('takes the label of the previous phrase on a short closing phrase', () => {
        const labeled = ShortPhraseLabeller.label(
            [phraseSpeaker(0, 10_000, VoiceLabel.THERAPIST), phraseSpeaker(10_000, 10_500, VoiceLabel.PATIENT, 500)],
            calibration,
        );

        expect(labeled[1].speakerLabel).toBe(VoiceLabel.THERAPIST);
    });

    it('keeps a lone short phrase when no neighbour can label it', () => {
        const labeled = ShortPhraseLabeller.label([phraseSpeaker(0, 500, VoiceLabel.PATIENT, 400)], calibration);

        expect(labeled[0].confidence).toBe(1);
    });
});
