import { TimedText } from '@/InferenceModel/Asr';
import { DiarizationPolicy } from '../../../src/Pipeline/Diarize/DiarizationPolicy';
import { SpeakerLabeledPhrase } from '../../../src/Pipeline/Diarize/SpeakerLabeledPhrase';
import { SpeakerTimeline } from '../../../src/Pipeline/Diarize/SpeakerTimeline';

const policy = DiarizationPolicy.create();

const job = (startMs: number, endMs: number): TimedText => new TimedText(startMs, endMs, 'texte');

const phraseSpeaker = (
    startMs: number,
    endMs: number,
    label: string,
    confidence = 1,
    voiceprintMs = 10000,
) => new SpeakerLabeledPhrase(startMs, endMs, label, 0.8, confidence, voiceprintMs);

const makeTimeline = (): SpeakerTimeline =>
    SpeakerTimeline.create([phraseSpeaker(0, 10000, 'therapist'), phraseSpeaker(10000, 20000, 'patient')], policy);

describe('SpeakerTimeline', () => {
    it('attributes a job inside one measured phraseSpeaker with full confidence', () => {
        const attribution = makeTimeline().attribute(job(2000, 4000));

        expect(attribution.speakerLabel).toBe('therapist');
        expect(attribution.speakerConfidence).toBe(1);
        expect(attribution.timedText.startMs).toBe(2000);
        expect(attribution.timedText.endMs).toBe(4000);
    });

    it('dilutes a job straddling two speakers without cutting it', () => {
        const attribution = makeTimeline().attribute(job(8000, 14000));

        expect(attribution.speakerLabel).toBe('patient');
        expect(attribution.speakerConfidence).toBeCloseTo(4000 / 6000, 5);
        expect(attribution.timedText.endMs).toBe(14000);
    });

    it('splits the confidence evenly on an exact tie and keeps the earlier phraseSpeaker', () => {
        const attribution = makeTimeline().attribute(job(4000, 16000));

        expect(attribution.speakerLabel).toBe('therapist');
        expect(attribution.speakerConfidence).toBe(0.5);
    });

    it('deduces the label of a too-short phraseSpeaker from the previous phraseSpeaker with a low confidence', () => {
        const timeline = SpeakerTimeline.create(
            [
                phraseSpeaker(0, 5000, 'therapist'),
                phraseSpeaker(5000, 5400, 'patient', 1, 400),
                phraseSpeaker(5400, 15000, 'patient'),
            ],
            policy,
        );

        const attribution = timeline.attribute(job(5100, 5300));

        expect(attribution.speakerLabel).toBe('therapist');
        expect(attribution.speakerConfidence).toBe(policy.deducedConfidence);
    });

    it('deduces the label of a short opening phraseSpeaker from the next phraseSpeaker', () => {
        const timeline = SpeakerTimeline.create(
            [phraseSpeaker(0, 600, 'therapist', 1, 500), phraseSpeaker(600, 10000, 'patient')],
            policy,
        );

        const attribution = timeline.attribute(job(0, 600));

        expect(attribution.speakerLabel).toBe('patient');
        expect(attribution.speakerConfidence).toBe(policy.deducedConfidence);
    });

    it('never loses a job: a job in an uncovered gap falls back to the nearest phraseSpeaker', () => {
        const timeline = SpeakerTimeline.create([phraseSpeaker(1000, 5000, 'therapist')], policy);

        const before = timeline.attribute(job(-500, 200));
        const after = timeline.attribute(job(6000, 8000));

        expect(before.speakerLabel).toBe('therapist');
        expect(before.speakerConfidence).toBe(1);
        expect(after.speakerLabel).toBe('therapist');
    });

    it('attributes every job on a fragmented timeline (zero loss)', () => {
        const timeline = SpeakerTimeline.create(
            [
                phraseSpeaker(0, 4000, 'therapist'),
                phraseSpeaker(6000, 9000, 'patient'),
                phraseSpeaker(12000, 20000, 'therapist'),
            ],
            policy,
        );
        const jobs = [job(500, 1500), job(6500, 7500), job(13000, 15000), job(19000, 21000)];

        const attributions = jobs.map((timedText) => timeline.attribute(timedText));

        expect(attributions).toHaveLength(jobs.length);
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
        const timeline = SpeakerTimeline.create([], policy);

        const attribution = timeline.attribute(job(0, 1000));

        expect(attribution.speakerLabel).toBe('');
        expect(attribution.speakerConfidence).toBe(0);
    });

    it('attributes a zero-duration job by its position', () => {
        const attribution = makeTimeline().attribute(job(12000, 12000));

        expect(attribution.speakerLabel).toBe('patient');
        expect(attribution.speakerConfidence).toBe(1);
    });
});
