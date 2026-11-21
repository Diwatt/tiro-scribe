import { TimedText } from '@/InferenceModel/Asr';
import { SpeakerLabeledPhrase } from '../../../src/Pipeline/Diarize/SpeakerLabeledPhrase';
import { SpeakerTimeline } from '../../../src/Pipeline/Diarize/SpeakerTimeline';

const unit = (startMs: number, endMs: number): TimedText => new TimedText(startMs, endMs, 'texte');

const phraseSpeaker = (
    startMs: number,
    endMs: number,
    label: string,
    confidence = SpeakerTimeline.MEASURED_CONFIDENCE,
    voiceprintMs = 10000,
) => new SpeakerLabeledPhrase(startMs, endMs, label, 0.8, confidence, voiceprintMs);

const makeTimeline = (): SpeakerTimeline =>
    SpeakerTimeline.create([phraseSpeaker(0, 10000, 'therapist'), phraseSpeaker(10000, 20000, 'patient')]);

describe('SpeakerTimeline', () => {
    it('attributes a unit inside one measured phraseSpeaker with full confidence', () => {
        const attribution = makeTimeline().attribute(unit(2000, 4000));

        expect(attribution.speakerLabel).toBe('therapist');
        expect(attribution.speakerConfidence).toBe(1);
        expect(attribution.timedText.startMs).toBe(2000);
        expect(attribution.timedText.endMs).toBe(4000);
    });

    it('dilutes a unit straddling two speakers without cutting it', () => {
        const attribution = makeTimeline().attribute(unit(8000, 14000));

        expect(attribution.speakerLabel).toBe('patient');
        expect(attribution.speakerConfidence).toBeCloseTo(4000 / 6000, 5);
        expect(attribution.timedText.endMs).toBe(14000);
    });

    it('splits the confidence evenly on an exact tie and keeps the earlier phraseSpeaker', () => {
        const attribution = makeTimeline().attribute(unit(4000, 16000));

        expect(attribution.speakerLabel).toBe('therapist');
        expect(attribution.speakerConfidence).toBe(0.5);
    });

    it('deduces the label of a too-short phraseSpeaker from the previous phraseSpeaker with a low confidence', () => {
        const timeline = SpeakerTimeline.create([
            phraseSpeaker(0, 5000, 'therapist'),
            phraseSpeaker(5000, 5400, 'patient', SpeakerTimeline.MEASURED_CONFIDENCE, 400),
            phraseSpeaker(5400, 15000, 'patient'),
        ]);

        const attribution = timeline.attribute(unit(5100, 5300));

        expect(attribution.speakerLabel).toBe('therapist');
        expect(attribution.speakerConfidence).toBe(SpeakerTimeline.DEDUCED_CONFIDENCE);
    });

    it('deduces the label of a short opening phraseSpeaker from the next phraseSpeaker', () => {
        const timeline = SpeakerTimeline.create([
            phraseSpeaker(0, 600, 'therapist', SpeakerTimeline.MEASURED_CONFIDENCE, 500),
            phraseSpeaker(600, 10000, 'patient'),
        ]);

        const attribution = timeline.attribute(unit(0, 600));

        expect(attribution.speakerLabel).toBe('patient');
        expect(attribution.speakerConfidence).toBe(SpeakerTimeline.DEDUCED_CONFIDENCE);
    });

    it('never loses a unit: a unit in an uncovered gap falls back to the nearest phraseSpeaker', () => {
        const timeline = SpeakerTimeline.create([phraseSpeaker(1000, 5000, 'therapist')]);

        const before = timeline.attribute(unit(-500, 200));
        const after = timeline.attribute(unit(6000, 8000));

        expect(before.speakerLabel).toBe('therapist');
        expect(before.speakerConfidence).toBe(1);
        expect(after.speakerLabel).toBe('therapist');
    });

    it('attributes every unit on a fragmented timeline (zero loss)', () => {
        const timeline = SpeakerTimeline.create([
            phraseSpeaker(0, 4000, 'therapist'),
            phraseSpeaker(6000, 9000, 'patient'),
            phraseSpeaker(12000, 20000, 'therapist'),
        ]);
        const units = [unit(500, 1500), unit(6500, 7500), unit(13000, 15000), unit(19000, 21000)];

        const attributions = units.map((timedText) => timeline.attribute(timedText));

        expect(attributions).toHaveLength(units.length);
        for (const attribution of attributions) {
            expect(attribution.speakerLabel.length).toBeGreaterThan(0);
        }
        expect(attributions.map((attribution) => attribution.speakerLabel)).toEqual([
            'therapist',
            'patient',
            'therapist',
            'therapist',
        ]);
    });

    it('attributes with zero confidence when the timeline holds no phraseSpeaker', () => {
        const timeline = SpeakerTimeline.create([]);

        const attribution = timeline.attribute(unit(0, 1000));

        expect(attribution.speakerLabel).toBe('');
        expect(attribution.speakerConfidence).toBe(0);
    });

    it('attributes a zero-duration unit by its position', () => {
        const attribution = makeTimeline().attribute(unit(12000, 12000));

        expect(attribution.speakerLabel).toBe('patient');
        expect(attribution.speakerConfidence).toBe(1);
    });
});
