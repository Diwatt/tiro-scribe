/**
 * EncounterProsodyMeasurer tests: the prosody measures of one encounter are
 * computed from the persisted per-turn prosody rows joined to the reliably
 * attributed CURRENT turns, the merged turns and the voice activity trace.
 * Missing samples leave a measure absent (never zero), out-of-bounds and
 * octave-error values are rejected and never aggregated, and a corrected
 * speaker label recomputes everything.
 */

import { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import {
    ArticulationRateAnalyzer,
    EncounterMeasure,
    EncounterProsodyMeasurer,
    EncounterTimelineMeasurer,
    PitchTurnSelector,
    ProsodyMeasureAggregator,
    ProsodyMeasureKind,
    ProsodyMeasurePolicy,
    ProsodyStep,
    ProsodyTrackSetBuilder,
    ProsodyTurnMatcher,
    MeasureSynthesis,
    TurnPreparation,
    VoiceRegisterClassifier,
    ProsodyTurnSelector,
    RejectedMeasureFinder,
    RejectedMeasureKind,
    ResponseDelayAnalyzer,
    SpeechTurnMerger,
    VoiceActivityTrace,
    VoicedCoverageMeasurer,
    VoicedInterval,
} from '@/Pipeline';

const turnOf = (
    id: string,
    startTime: number,
    endTime: number,
    speakerLabel: string,
    speakerConfidence = 1,
    text = 'texte',
): SpeechTurn => new SpeechTurn(id, startTime, endTime, text, 0.9, new SpeakerAttribution(speakerLabel, speakerConfidence), new AsrOrigin('fr', 0));

const histogramOf = (...entries: readonly [number, number][]): number[] => {
    const counts = new Array<number>(77).fill(0);
    for (const [index, count] of entries) {
        counts[index] = count;
    }

    return counts;
};

const rowOf = (turnId: string, overrides: Partial<TurnProsodyRecord> = {}): TurnProsodyRecord =>
    new TurnProsodyRecord({
        encounterId: 'encounter-1',
        turnId,
        segmentIndex: 0,
        speakerLabel: 'patient',
        startTime: 0,
        endTime: 1_000,
        nbFrames: 10,
        voicedRatio: 1,
        medianPitchHz: 200,
        pitchDispersionSemitones: 2,
        averageIntensityDbfs: -25,
        intensityDispersionDb: 3,
        speakingRateWordsPerMinute: 120,
        nbSyllables: null,
        modelName: 'crepe-tiny',
        modelVersion: '1.0.0',
        dspVersion: ProsodyStep.DSP_VERSION,
        ...overrides,
    });

const traceOf = (...intervals: readonly [number, number][]): VoiceActivityTrace =>
    new VoiceActivityTrace(intervals.map(([startMs, endMs]) => new VoicedInterval(startMs, endMs)));

const encounterOf = (totalDurationMs: number): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', totalDuration: totalDurationMs, patientId: 'patient-1' });

const analyzer = (): EncounterProsodyMeasurer => {
    const policy = ProsodyMeasurePolicy.default();

    return new EncounterProsodyMeasurer(
        new TurnPreparation(
            new ProsodyTurnSelector(policy),
            new SpeechTurnMerger(),
            new ProsodyTurnMatcher(),
            new PitchTurnSelector(policy),
        ),
        new EncounterMeasure(
            new ArticulationRateAnalyzer(policy),
            new ResponseDelayAnalyzer(),
            new EncounterTimelineMeasurer(),
            new VoicedCoverageMeasurer(policy),
        ),
        new MeasureSynthesis(
            new ProsodyMeasureAggregator(policy),
            new RejectedMeasureFinder(policy),
            new ProsodyTrackSetBuilder(policy),
            new VoiceRegisterClassifier(policy),
        ),
    );
};

const SPEECH_TEXT = 'le petit chat';

describe('EncounterProsodyMeasurer', () => {
    it('measures the encounter from the retained turns, merged turns and voice activity trace', () => {
        const turns = [
            turnOf('therapist-1', 0, 2_000, 'therapist'),
            turnOf('patient-1', 2_500, 6_500, 'patient', 1, SPEECH_TEXT),
            turnOf('patient-2', 6_500, 9_500, 'patient', 1, SPEECH_TEXT),
        ];
        const rows = [
            rowOf('therapist-1', { nbFrames: 100, voicedRatio: 1, averageIntensityDbfs: -25 }),
            rowOf('patient-1', {
                startTime: 2_500,
                endTime: 6_500,
                medianPitchHz: 200,
                pitchDispersionSemitones: 2,
                intensityDispersionDb: 3,
                averageIntensityDbfs: -20,
                nbFrames: 500,
                voicedRatio: 1,
                nbSyllables: 4,
                pitchHistogram: histogramOf([0, 10], [40, 10]),
            }),
            rowOf('patient-2', {
                startTime: 6_500,
                endTime: 9_500,
                medianPitchHz: 220,
                pitchDispersionSemitones: 4,
                intensityDispersionDb: 5,
                averageIntensityDbfs: -10,
                nbFrames: 500,
                voicedRatio: 1,
                nbSyllables: 4,
                pitchHistogram: histogramOf([0, 10], [40, 10]),
            }),
        ];
        const trace = traceOf([0, 2_000], [2_500, 3_500], [6_000, 9_500]);

        const reading = analyzer().read(encounterOf(10_000), rows, turns, trace);

        // Median pitch reads the merged histograms (20 frames in bin 0, 20 in bin 40): the middle lands in bin 0.
        expect(reading.getValue(ProsodyMeasureKind.MedianPitch)).toBeCloseTo(51.5, 1);
        expect(reading.voiceRegisterDistribution).not.toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.PitchVariability)).toBe(3);
        expect(reading.getValue(ProsodyMeasureKind.PitchRangeSemitones)).toBeCloseTo(20.3, 6);
        expect(reading.getValue(ProsodyMeasureKind.IntensityVariability)).toBe(4);
        expect(reading.getValue(ProsodyMeasureKind.RelativeIntensity)).toBe(10);
        expect(reading.getValue(ProsodyMeasureKind.ArticulationRate)).toBeCloseTo(16 / 9, 6);
        expect(reading.getValue(ProsodyMeasureKind.PauseRatio)).toBeCloseTo((2_500 / 7_000) * 100, 6);
        expect(reading.getValue(ProsodyMeasureKind.MedianPauseDuration)).toBe(2.5);
        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBeCloseTo(60 / 7, 6);
        expect(reading.getValue(ProsodyMeasureKind.ResponseDelay)).toBe(0.5);
        expect(reading.getValue(ProsodyMeasureKind.TalkTime)).toBeCloseTo((7_000 / 9_000) * 100, 6);
        expect(reading.getValue(ProsodyMeasureKind.TurnLength)).toBe(7);
        expect(reading.rejected).toEqual([]);
        expect(reading.aggregate.responseDelay).toEqual(expect.objectContaining({ medianMs: 500, p90Ms: 500, nbSamples: 1 }));
        expect(reading.timeline.spokenMs).toBe(7_000);
        expect(reading.turnCoverage.nbPatientTurns).toBe(2);
        expect(reading.turnCoverage.nbVoicedPatientTurns).toBe(2);
        expect(reading.turnCoverage.nbExcludedTurns).toBe(0);
        expect(reading.turnCoverage.hasSufficientVoicedCoverage).toBe(true);
        expect(reading.provenance.dspVersion).toBe(ProsodyStep.DSP_VERSION);
        expect(reading.provenance.modelVersion).toBe('1.0.0');
        expect(reading.tracks.pitch.values).toEqual([210]);
        expect(reading.tracks.intensity.values).toEqual([-15]);
        expect(reading.tracks.articulation.values).toEqual([expect.closeTo(16 / 9, 6)]);
        expect(reading.tracks.articulation.scaleMin).toBe(0);
        expect(reading.tracks.articulation.scaleMax).toBe(8);
        expect(reading.tracks.pitch.scaleMin).toBe(200);
        expect(reading.tracks.pitch.scaleMax).toBe(220);
    });

    it('keeps the pitch, intensity and intensity-gap measures absent on a turn without voiced frame', () => {
        const turns = [turnOf('patient-1', 0, 5_000, 'patient')];
        const rows = [
            rowOf('patient-1', {
                nbFrames: 0,
                voicedRatio: 0,
                medianPitchHz: 0,
                pitchDispersionSemitones: 0,
                averageIntensityDbfs: 0,
                intensityDispersionDb: 0,
            }),
        ];

        const reading = analyzer().read(encounterOf(5_000), rows, turns, traceOf());

        expect(reading.getValue(ProsodyMeasureKind.MedianPitch)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.PitchVariability)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.PitchRangeSemitones)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.IntensityVariability)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.RelativeIntensity)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.ArticulationRate)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.PauseRatio)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.MedianPauseDuration)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.TurnLength)).toBe(5);
        expect(reading.getValue(ProsodyMeasureKind.ResponseDelay)).toBeNull();
        expect(reading.turnCoverage.hasSufficientVoicedCoverage).toBe(false);
        expect(reading.tracks.pitch.values).toEqual([]);
        expect(reading.tracks.intensity.values).toEqual([]);
        expect(reading.tracks.articulation.values).toEqual([]);
    });

    it('collects pauses only inside retained patient merged turns', () => {
        const turns = [
            turnOf('therapist-1', 0, 3_000, 'therapist'),
            turnOf('patient-excluded', 3_000, 6_000, 'patient', 0.5),
            turnOf('patient-1', 6_000, 9_000, 'patient'),
        ];
        const rows = [rowOf('patient-1', { startTime: 6_000, endTime: 9_000, nbSyllables: 4 })];
        const trace = traceOf([0, 1_000], [2_000, 3_000], [3_000, 3_500], [5_000, 6_000], [6_000, 7_000], [8_000, 9_000]);

        const reading = analyzer().read(encounterOf(9_000), rows, turns, trace);

        expect(reading.getValue(ProsodyMeasureKind.MedianPauseDuration)).toBe(1);
        expect(reading.getLongPauses()).toEqual([]);
    });

    it('exposes the counted long pauses of the patient, in the order they happen', () => {
        const turns = [turnOf('patient-1', 0, 20_000, 'patient')];
        const rows = [rowOf('patient-1', { startTime: 0, endTime: 20_000, nbSyllables: 4 })];
        const trace = traceOf([0, 2_000], [5_000, 7_000], [12_000, 20_000]);

        const reading = analyzer().read(encounterOf(20_000), rows, turns, trace);

        expect(reading.getLongPauses().map((pause) => [pause.startMs, pause.endMs])).toEqual([
            [2_000, 5_000],
            [7_000, 12_000],
        ]);
    });

    it('measures no exchange measure without a patient turn', () => {
        const turns = [turnOf('therapist-1', 0, 2_000, 'therapist')];

        const reading = analyzer().read(encounterOf(2_000), [], turns, traceOf());

        expect(reading.getValue(ProsodyMeasureKind.TalkTime)).toBe(0);
        expect(reading.getValue(ProsodyMeasureKind.TurnLength)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.ResponseDelay)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.RelativeIntensity)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.ArticulationRate)).toBeNull();
        expect(reading.timeline.spokenMs).toBe(0);
        expect(reading.turnCoverage.nbPatientTurns).toBe(0);
        expect(reading.turnCoverage.hasSufficientVoicedCoverage).toBe(false);
        expect(reading.tracks.pitch.values).toEqual([]);
    });

    it('rejects the values outside the physiological limits instead of aggregating them', () => {
        const turns = [
            turnOf('patient-1', 0, 1_000, 'patient', 1, SPEECH_TEXT),
            turnOf('patient-2', 1_000, 2_000, 'patient', 1, SPEECH_TEXT),
            turnOf('patient-3', 2_000, 35_000, 'patient', 1, SPEECH_TEXT),
        ];
        const rows = [
            rowOf('patient-1', {
                medianPitchHz: 500,
                pitchDispersionSemitones: 2,
                intensityDispersionDb: 2,
                speakingRateWordsPerMinute: 400,
                nbSyllables: 4,
            }),
            rowOf('patient-2', {
                medianPitchHz: 50,
                pitchDispersionSemitones: 1,
                intensityDispersionDb: 1,
                speakingRateWordsPerMinute: 30,
                nbSyllables: 4,
            }),
            rowOf('patient-3', {
                nbFrames: 0,
                voicedRatio: 0,
                medianPitchHz: 0,
                pitchDispersionSemitones: 0,
                averageIntensityDbfs: 0,
                intensityDispersionDb: 0,
                nbSyllables: 4,
            }),
        ];
        const trace = traceOf([2_000, 2_500], [34_500, 35_000]);

        const reading = analyzer().read(encounterOf(35_000), rows, turns, trace);

        expect(reading.rejected).toEqual([
            expect.objectContaining({ kind: RejectedMeasureKind.Pitch, value: 500, durationMs: 1_000, time: '0:00' }),
            expect.objectContaining({
                kind: RejectedMeasureKind.ArticulationRate,
                value: 12,
                durationMs: 1_000,
                time: '0:00',
            }),
            expect.objectContaining({ kind: RejectedMeasureKind.Pause, value: 32, durationMs: 32_000, time: '0:02' }),
        ]);
        expect(reading.getValue(ProsodyMeasureKind.MedianPitch)).toBe(50);
        expect(reading.getValue(ProsodyMeasureKind.PitchVariability)).toBe(1);
        expect(reading.getValue(ProsodyMeasureKind.ArticulationRate)).toBeNull();
        expect(reading.getValue(ProsodyMeasureKind.IntensityVariability)).toBe(1.5);
        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBe(0);
        expect(reading.getValue(ProsodyMeasureKind.PauseRatio)).toBe(0);
        expect(reading.getValue(ProsodyMeasureKind.MedianPauseDuration)).toBeNull();
    });

    it('rejects an octave error around the encounter median and weights the variability by voiced frames', () => {
        const turns = [
            turnOf('patient-1', 0, 1_000, 'patient'),
            turnOf('patient-2', 1_000, 2_000, 'patient'),
            turnOf('patient-3', 2_000, 3_000, 'patient'),
            turnOf('patient-4', 60_000, 61_000, 'patient'),
        ];
        const rows = [
            rowOf('patient-1', { medianPitchHz: 180, pitchDispersionSemitones: 1, nbFrames: 10, voicedRatio: 1 }),
            rowOf('patient-2', { medianPitchHz: 200, pitchDispersionSemitones: 2, nbFrames: 20, voicedRatio: 1 }),
            rowOf('patient-3', { medianPitchHz: 210, pitchDispersionSemitones: 3, nbFrames: 70, voicedRatio: 1 }),
            rowOf('patient-4', { medianPitchHz: 440, pitchDispersionSemitones: 4, nbFrames: 100, voicedRatio: 1 }),
        ];

        const reading = analyzer().read(encounterOf(61_000), rows, turns, traceOf());

        expect(reading.getValue(ProsodyMeasureKind.MedianPitch)).toBe(200);
        expect(reading.getValue(ProsodyMeasureKind.PitchVariability)).toBeCloseTo(
            (10 * 1 + 20 * 2 + 70 * 3) / 100,
            6,
        );
        expect(reading.rejected).toEqual([
            expect.objectContaining({ kind: RejectedMeasureKind.Pitch, value: 440 }),
        ]);
        expect(reading.tracks.pitch.values).toEqual([200, 200]);
    });

    it('applies the pause rate boundaries: 2 s is normal, 2 001 ms is long, over 30 s is rejected', () => {
        const turns = [turnOf('patient-1', 0, 40_000, 'patient', 1, 'le petit chat dort')];
        const rows = [rowOf('patient-1', { nbSyllables: 5 })];
        const trace = traceOf([0, 1_000], [3_000, 4_000], [34_000, 35_000]);

        const reading = analyzer().read(encounterOf(40_000), rows, turns, trace);

        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBeCloseTo(1 / (40 / 60), 6);
        expect(reading.getValue(ProsodyMeasureKind.ArticulationRate)).toBeCloseTo(5 / 3, 6);
        expect(reading.getValue(ProsodyMeasureKind.PauseRatio)).toBeCloseTo((32_000 / 35_000) * 100, 6);
        expect(reading.getValue(ProsodyMeasureKind.MedianPauseDuration)).toBe(16);
        expect(reading.rejected).toEqual([]);
    });

    it('counts a pause of exactly 30 s as a long pause, never as a rejected gap', () => {
        const turns = [turnOf('patient-1', 0, 31_000, 'patient', 1, 'le petit chat dort')];
        const rows = [rowOf('patient-1', { nbSyllables: 5 })];
        const trace = traceOf([0, 500], [30_500, 31_000]);

        const reading = analyzer().read(encounterOf(31_000), rows, turns, trace);

        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBeCloseTo(60 / 31, 6);
        expect(reading.getValue(ProsodyMeasureKind.ArticulationRate)).toBe(5);
        expect(reading.getValue(ProsodyMeasureKind.PauseRatio)).toBeCloseTo((30_000 / 31_000) * 100, 6);
        expect(reading.getValue(ProsodyMeasureKind.MedianPauseDuration)).toBe(30);
        expect(reading.rejected).toEqual([]);
    });

    it('recomputes the aggregate after a corrected speaker label', () => {
        const rows = [
            rowOf('turn-1', { medianPitchHz: 150, averageIntensityDbfs: -30 }),
            rowOf('turn-2', { medianPitchHz: 250, averageIntensityDbfs: -20 }),
        ];
        const turns = [turnOf('turn-1', 0, 1_000, 'patient'), turnOf('turn-2', 1_000, 3_000, 'therapist')];

        const before = analyzer().read(encounterOf(3_000), rows, turns, traceOf());
        const swapped = [turnOf('turn-1', 0, 1_000, 'therapist'), turnOf('turn-2', 1_000, 3_000, 'patient')];
        const after = analyzer().read(encounterOf(3_000), rows, swapped, traceOf());

        expect(before.getValue(ProsodyMeasureKind.MedianPitch)).toBe(150);
        expect(after.getValue(ProsodyMeasureKind.MedianPitch)).toBe(250);
        expect(before.getValue(ProsodyMeasureKind.TurnLength)).toBe(1);
        expect(after.getValue(ProsodyMeasureKind.TurnLength)).toBe(2);
        expect(before.getValue(ProsodyMeasureKind.IntensityVariability)).toBe(3);
        expect(before.getValue(ProsodyMeasureKind.RelativeIntensity)).toBe(-10);
        expect(after.getValue(ProsodyMeasureKind.RelativeIntensity)).toBe(10);
        expect(after.getValue(ProsodyMeasureKind.TalkTime)).toBeCloseTo((2_000 / 3_000) * 100, 6);
    });

    it('anchors the response delay on the voice activity trace, median and p90 kept', () => {
        const turns = [
            turnOf('therapist-1', 0, 1_000, 'therapist'),
            turnOf('patient-1', 1_100, 2_000, 'patient'),
            turnOf('therapist-2', 3_000, 4_000, 'therapist'),
            turnOf('patient-2', 4_400, 5_000, 'patient'),
            turnOf('therapist-3', 6_000, 7_000, 'therapist'),
            turnOf('patient-3', 7_300, 8_000, 'patient'),
        ];
        const trace = traceOf(
            [0, 1_000],
            [1_100, 2_000],
            [3_000, 4_000],
            [4_400, 5_000],
            [6_000, 7_000],
            [7_300, 8_000],
        );

        const reading = analyzer().read(encounterOf(8_000), [], turns, trace);

        expect(reading.aggregate.responseDelay).toEqual(
            expect.objectContaining({ medianMs: 300, p90Ms: 380, nbSamples: 3 }),
        );
        expect(reading.getValue(ProsodyMeasureKind.ResponseDelay)).toBe(0.3);
    });

    it('resists a 50 ms whisper jitter biting on the therapist voiced run', () => {
        const turns = [
            turnOf('therapist-1', 0, 3_950, 'therapist'),
            turnOf('patient-1', 3_950, 5_000, 'patient', 1, 'le petit chat dort'),
        ];
        const trace = traceOf([0, 4_000], [4_050, 5_000]);

        const reading = analyzer().read(encounterOf(5_000), [], turns, trace);

        expect(reading.aggregate.responseDelay).toEqual(expect.objectContaining({ medianMs: 50, nbSamples: 1 }));
        expect(reading.getValue(ProsodyMeasureKind.ResponseDelay)).toBe(0.05);
        expect(reading.getValue(ProsodyMeasureKind.LongPauses)).toBe(0);
        expect(reading.getValue(ProsodyMeasureKind.MedianPauseDuration)).toBeNull();
    });

    it('reads the version from the first row that carries one when a therapist intensity-only row comes first', () => {
        const turns = [
            turnOf('therapist-1', 0, 1_000, 'therapist'),
            turnOf('patient-1', 1_000, 5_000, 'patient'),
        ];
        const rows = [
            rowOf('therapist-1', {
                speakerLabel: 'therapist',
                nbFrames: 0,
                voicedRatio: 0,
                medianPitchHz: 0,
                pitchDispersionSemitones: 0,
                averageIntensityDbfs: -30,
                speakingRateWordsPerMinute: 0,
                modelName: '',
                modelVersion: '',
            }),
            rowOf('patient-1', {
                startTime: 1_000,
                endTime: 5_000,
                nbFrames: 500,
                voicedRatio: 1,
                averageIntensityDbfs: -20,
                pitchHistogram: histogramOf([40, 10]),
            }),
        ];

        const reading = analyzer().read(encounterOf(5_000), rows, turns, traceOf([0, 1_000], [1_000, 5_000]));

        expect(reading.provenance.dspVersion).toBe(ProsodyStep.DSP_VERSION);
        expect(reading.provenance.modelVersion).toBe('1.0.0');
        expect(reading.getValue(ProsodyMeasureKind.RelativeIntensity)).toBe(10);
    });

    it('keeps the relative intensity absent without a valid therapist turn', () => {
        const turns = [turnOf('patient-1', 0, 1_000, 'patient')];
        const rows = [rowOf('patient-1')];

        const reading = analyzer().read(encounterOf(1_000), rows, turns, traceOf());

        expect(reading.getValue(ProsodyMeasureKind.RelativeIntensity)).toBeNull();
    });

    it('weights the therapist intensity by duration when its row carries no pitch frame', () => {
        const turns = [
            turnOf('patient-1', 0, 1_000, 'patient'),
            turnOf('therapist-1', 1_000, 3_000, 'therapist'),
            turnOf('therapist-2', 3_000, 4_000, 'therapist'),
        ];
        const rows = [
            rowOf('patient-1', { averageIntensityDbfs: -20, nbFrames: 10, voicedRatio: 1 }),
            rowOf('therapist-1', { averageIntensityDbfs: -30, nbFrames: 0, voicedRatio: 0, startTime: 1_000, endTime: 3_000 }),
            rowOf('therapist-2', { averageIntensityDbfs: 0, nbFrames: 0, voicedRatio: 0, startTime: 3_000, endTime: 4_000 }),
        ];

        const reading = analyzer().read(encounterOf(4_000), rows, turns, traceOf());

        expect(reading.getValue(ProsodyMeasureKind.RelativeIntensity)).toBe(10);
    });

    it('weights the relative intensity by voiced frames so a silent turn does not drag it down', () => {
        const turns = [
            turnOf('patient-1', 0, 1_000, 'patient'),
            turnOf('patient-2', 1_000, 2_000, 'patient'),
            turnOf('therapist-1', 2_000, 3_000, 'therapist'),
        ];
        const rows = [
            rowOf('patient-1', { averageIntensityDbfs: -20, nbFrames: 10, voicedRatio: 1 }),
            rowOf('patient-2', { averageIntensityDbfs: -120, nbFrames: 100, voicedRatio: 0 }),
            rowOf('therapist-1', { averageIntensityDbfs: -30, nbFrames: 10, voicedRatio: 1 }),
        ];

        const reading = analyzer().read(encounterOf(3_000), rows, turns, traceOf());

        expect(reading.getValue(ProsodyMeasureKind.RelativeIntensity)).toBe(10);
    });

    it('excludes doubtful, unattributed and unconfident turns and counts them', () => {
        const turns = [
            turnOf('patient-1', 0, 1_000, 'patient', 0.8),
            turnOf('patient-2', 1_000, 2_000, 'patient', 1),
            turnOf('raw', 2_000, 3_000, SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 1),
            turnOf('therapist-1', 3_000, 4_000, 'therapist', 0.9),
        ];
        const rows = [
            rowOf('patient-1', { medianPitchHz: 500, speakingRateWordsPerMinute: 400 }),
            rowOf('patient-2', { medianPitchHz: 200 }),
        ];

        const reading = analyzer().read(encounterOf(4_000), rows, turns, traceOf());

        expect(reading.turnCoverage.nbExcludedTurns).toBe(2);
        expect(reading.turnCoverage.nbPatientTurns).toBe(1);
        expect(reading.getValue(ProsodyMeasureKind.MedianPitch)).toBe(200);
        expect(reading.rejected).toEqual([]);
    });

    it('buckets the pitch and intensity curves by minute and the articulation curve by five minutes', () => {
        const turns = [
            turnOf('patient-1', 0, 5_000, 'patient'),
            turnOf('therapist-1', 5_000, 6_000, 'therapist'),
            turnOf('patient-2', 360_000, 365_000, 'patient'),
            turnOf('therapist-2', 365_000, 366_000, 'therapist'),
            turnOf('patient-3', 600_000, 605_000, 'patient'),
        ];
        const rows = [
            rowOf('patient-1', { medianPitchHz: 200, nbSyllables: 1 }),
            rowOf('patient-2', { startTime: 360_000, endTime: 365_000, medianPitchHz: 300, nbSyllables: 1 }),
            rowOf('patient-3', { startTime: 600_000, endTime: 605_000, medianPitchHz: 150, nbSyllables: 1 }),
        ];
        const trace = traceOf([0, 500], [360_000, 360_400], [600_000, 600_500]);

        const reading = analyzer().read(encounterOf(660_000), rows, turns, trace);

        expect(reading.tracks.pitch.values).toEqual([200, 200, 200, 200, 200, 200, 300, 300, 300, 300, 150]);
        expect(reading.tracks.articulation.values).toEqual([2, 2.5, 2]);
        expect(reading.tracks.articulation.scaleMin).toBe(0);
        expect(reading.tracks.articulation.scaleMax).toBe(8);
    });

    it('flags an encounter below the voiced coverage floor', () => {
        const turns = [turnOf('patient-1', 0, 1_000, 'patient')];
        const rows = [rowOf('patient-1', { nbFrames: 10, voicedRatio: 0.2 })];

        expect(analyzer().read(encounterOf(1_000), rows, turns, traceOf()).turnCoverage.hasSufficientVoicedCoverage).toBe(
            false,
        );
    });
});
