import { TimedText } from '@/InferenceModel/Asr';
import { MeasuredSpeechEvidence } from '@/Entity/Value/MeasuredSpeechEvidence';
import { DiarizationCalibration } from '../../../src/Pipeline/Diarize/Value/DiarizationCalibration';
import { PhraseAttribution } from '../../../src/Pipeline/Diarize/Value/PhraseAttribution';
import { SpeakerTimeline } from '../../../src/Pipeline/Diarize/Value/SpeakerTimeline';
import { VoiceLabel } from '../../../src/Pipeline/Diarize/Value/VoiceLabel';

const calibration = DiarizationCalibration.calibrated();

const job = (startMs: number, endMs: number): TimedText => new TimedText(startMs, endMs, 'texte');

const phraseSpeaker = (
    startMs: number,
    endMs: number,
    label: string,
    confidence = 1,
    voiceprintMs = 10000,
) => new PhraseAttribution(startMs, endMs, label, 0.8, confidence, voiceprintMs);

const makeTimeline = (): SpeakerTimeline =>
    SpeakerTimeline.create([phraseSpeaker(0, 10000, 'therapist'), phraseSpeaker(10000, 20000, 'patient')], calibration);

function measuredEvidenceOf(attribution: { evidence: unknown }): MeasuredSpeechEvidence {
    const evidence = attribution.evidence;
    if (!(evidence instanceof MeasuredSpeechEvidence)) {
        throw new Error('expected measured evidence');
    }

    return evidence;
}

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

    it('breaks an exact overlap tie on the patient phraseSpeaker (doubt leans patient)', () => {
        const attribution = makeTimeline().attribute(job(4000, 16000));

        expect(attribution.speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(attribution.speakerConfidence).toBe(0.5);
    });

    it('deduces a too-short phraseSpeaker between disagreeing neighbours as patient', () => {
        const timeline = SpeakerTimeline.create(
            [
                phraseSpeaker(0, 5000, VoiceLabel.THERAPIST),
                phraseSpeaker(5000, 5400, VoiceLabel.PATIENT, 1, 400),
                phraseSpeaker(5400, 15000, VoiceLabel.PATIENT),
            ],
            calibration,
        );

        const attribution = timeline.attribute(job(5100, 5300));

        expect(attribution.speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(attribution.speakerConfidence).toBe(calibration.deducedConfidence);
    });

    it('deduces a too-short phraseSpeaker as patient whatever the neighbour order', () => {
        const timeline = SpeakerTimeline.create(
            [
                phraseSpeaker(0, 5000, VoiceLabel.PATIENT),
                phraseSpeaker(5000, 5400, VoiceLabel.PATIENT, 1, 400),
                phraseSpeaker(5400, 15000, VoiceLabel.THERAPIST),
            ],
            calibration,
        );

        const attribution = timeline.attribute(job(5100, 5300));

        expect(attribution.speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(attribution.speakerConfidence).toBe(calibration.deducedConfidence);
    });

    it('deduces a too-short phraseSpeaker between agreeing neighbours as their shared label', () => {
        const timeline = SpeakerTimeline.create(
            [
                phraseSpeaker(0, 5000, VoiceLabel.THERAPIST),
                phraseSpeaker(5000, 5400, VoiceLabel.PATIENT, 1, 400),
                phraseSpeaker(5400, 15000, VoiceLabel.THERAPIST),
            ],
            calibration,
        );

        const attribution = timeline.attribute(job(5100, 5300));

        expect(attribution.speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(attribution.speakerConfidence).toBe(calibration.deducedConfidence);
    });

    it('deduces the label of a short opening phraseSpeaker from the next phraseSpeaker', () => {
        const timeline = SpeakerTimeline.create(
            [phraseSpeaker(0, 600, 'therapist', 1, 500), phraseSpeaker(600, 10000, 'patient')],
            calibration,
        );

        const attribution = timeline.attribute(job(0, 600));

        expect(attribution.speakerLabel).toBe('patient');
        expect(attribution.speakerConfidence).toBe(calibration.deducedConfidence);
    });

    it('never loses a job: a job in an uncovered gap falls back to the nearest phraseSpeaker', () => {
        const timeline = SpeakerTimeline.create([phraseSpeaker(1000, 5000, 'therapist')], calibration);

        const before = timeline.attribute(job(-500, 200));
        const after = timeline.attribute(job(6000, 8000));

        expect(before.speakerLabel).toBe('therapist');
        expect(before.speakerConfidence).toBe(1);
        expect(after.speakerLabel).toBe('therapist');
    });

    it('falls back to the patient phraseSpeaker on an equidistant job', () => {
        const timeline = SpeakerTimeline.create(
            [phraseSpeaker(0, 5000, VoiceLabel.THERAPIST), phraseSpeaker(15000, 20000, VoiceLabel.PATIENT)],
            calibration,
        );

        const attribution = timeline.attribute(job(10000, 11000));

        expect(attribution.speakerLabel).toBe(VoiceLabel.PATIENT);
    });

    it('attributes every job on a fragmented timeline (zero loss)', () => {
        const timeline = SpeakerTimeline.create(
            [
                phraseSpeaker(0, 4000, 'therapist'),
                phraseSpeaker(6000, 9000, 'patient'),
                phraseSpeaker(12000, 20000, 'therapist'),
            ],
            calibration,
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
        const timeline = SpeakerTimeline.create([], calibration);

        const attribution = timeline.attribute(job(0, 1000));

        expect(attribution.speakerLabel).toBe('');
        expect(attribution.speakerConfidence).toBe(0);
    });

    it('attributes a zero-duration job by its position', () => {
        const attribution = makeTimeline().attribute(job(12000, 12000));

        expect(attribution.speakerLabel).toBe('patient');
        expect(attribution.speakerConfidence).toBe(1);
    });

    it('does not let intra-turn silences dilute a mono-speaker job', () => {
        // the turn spans 2500ms but only 2000ms of speech: the purity runs
        // over the phrases' covered span, not over the raw turn bounds
        const timeline = SpeakerTimeline.create(
            [phraseSpeaker(0, 1000, VoiceLabel.THERAPIST), phraseSpeaker(1500, 2500, VoiceLabel.THERAPIST)],
            calibration,
        );

        const attribution = timeline.attribute(job(0, 2500));

        expect(attribution.speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(attribution.speakerConfidence).toBe(1);
    });

    it('keeps a true two-voice overlap in the gray band', () => {
        const timeline = SpeakerTimeline.create(
            [phraseSpeaker(0, 1000, VoiceLabel.THERAPIST), phraseSpeaker(1000, 2000, VoiceLabel.PATIENT)],
            calibration,
        );

        const attribution = timeline.attribute(job(0, 2000));

        const evidence = measuredEvidenceOf(attribution);

        expect(attribution.speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(attribution.speakerConfidence).toBe(0.5);
        expect(evidence.speakerPurity).toBe(0.5);
        expect(evidence.speakerReliability).toBe(1);
    });

    it('carries the purity, reliability and Ward margin of the vote separately', () => {
        const timeline = SpeakerTimeline.create(
            [
                new PhraseAttribution(0, 1000, VoiceLabel.PATIENT, 0.9, 1, 10000, 0.2),
                new PhraseAttribution(1000, 2000, VoiceLabel.PATIENT, 0.9, 0.8, 10000, 0.4),
            ],
            calibration,
        );

        const attribution = timeline.attribute(job(0, 2000));

        const evidence = measuredEvidenceOf(attribution);

        expect(evidence.speakerPurity).toBe(1);
        expect(evidence.speakerReliability).toBeCloseTo(0.9, 5);
        expect(evidence.wardMargin).toBeCloseTo(0.3, 5);
        expect(attribution.speakerConfidence).toBeCloseTo(0.9, 5);
    });
});
