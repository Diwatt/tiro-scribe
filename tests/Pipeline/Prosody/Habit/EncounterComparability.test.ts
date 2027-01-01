/**
 * EncounterComparability tests: the single habit comparability rule requires
 * current measures, a same non-empty device, enough voiced speech, the 60 s
 * voiced floor and a measurable quiet enough room, and both the history filter
 * and the Voice tab read it.
 */

import {
    EncounterComparability,
    EncounterComparabilityIssue,
    EncounterProsodyMeasurement,
    EncounterTimeline,
    MeasureProvenance,
    ProsodyAggregate,
    ProsodyMeasureKind,
    ProsodyStep,
    ProsodyTrack,
    ProsodyTrackSet,
    TurnCoverage,
} from '@/Pipeline';

const readingOf = (
    overrides: {
        spokenMs?: number;
        hasSufficientVoicedCoverage?: boolean;
        signalToNoiseDb?: number | null;
        deviceModel?: string;
        dspVersion?: string;
        modelVersion?: string;
        nbPatientTurns?: number;
    } = {},
): EncounterProsodyMeasurement =>
    new EncounterProsodyMeasurement(
        new ProsodyAggregate(new Map([[ProsodyMeasureKind.ArticulationRate, 4]]), null),
        [],
        new EncounterTimeline(600_000, overrides.spokenMs ?? 300_000),
        new TurnCoverage(
            overrides.nbPatientTurns ?? 200,
            overrides.nbPatientTurns ?? 200,
            0,
            overrides.hasSufficientVoicedCoverage ?? true,
        ),
        new MeasureProvenance(
            overrides.dspVersion ?? ProsodyStep.DSP_VERSION,
            overrides.modelVersion ?? '1.0.0',
            overrides.signalToNoiseDb === undefined ? 30 : overrides.signalToNoiseDb,
            overrides.deviceModel ?? 'iPad8,10',
        ),
        new ProsodyTrackSet(new ProsodyTrack([], 0, 1), new ProsodyTrack([], 0, 1), new ProsodyTrack([], 0, 1)),
        null,
    );

describe('EncounterComparability', () => {
    const comparability = new EncounterComparability();

    it('accepts an encounter meeting every floor, including the exact boundaries', () => {
        const reading = readingOf({ spokenMs: 180_000, signalToNoiseDb: 12 });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([]);
    });

    it('rejects a reading measured with an older DSP version', () => {
        const reading = readingOf({ dspVersion: 'prosody-dsp@2.1.0' });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.OutdatedMeasures,
        ]);
    });

    it('rejects a reading without a model version', () => {
        const reading = readingOf({ modelVersion: '' });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.OutdatedMeasures,
        ]);
    });

    it('rejects a spoken duration one millisecond below the floor', () => {
        const reading = readingOf({ spokenMs: 179_999 });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.NotEnoughSpeech,
        ]);
    });

    it('accepts a spoken duration just above the floor', () => {
        const reading = readingOf({ spokenMs: 180_500 });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([]);
    });

    it('rejects two minutes of speech even with fifty patient turns', () => {
        const reading = readingOf({ spokenMs: 120_000, nbPatientTurns: 50 });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.NotEnoughSpeech,
        ]);
    });

    it('rejects an encounter without sufficient voiced coverage', () => {
        const reading = readingOf({ hasSufficientVoicedCoverage: false });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.NotEnoughSpeech,
        ]);
    });

    it('rejects an unmeasurable noise floor without calling it noisy', () => {
        const reading = readingOf({ signalToNoiseDb: null });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.UnmeasurableNoiseFloor,
        ]);
    });

    it('rejects a noisy room below the signal-to-noise floor', () => {
        const reading = readingOf({ signalToNoiseDb: 11.9 });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.NoisyRoom,
        ]);
    });

    it('rejects an encounter without a device model', () => {
        const reading = readingOf({ deviceModel: '' });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.OtherDevice,
        ]);
    });

    it('rejects an encounter on another device than the habit', () => {
        const reading = readingOf({ deviceModel: 'iPhone 16' });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.OtherDevice,
        ]);
    });

    it('accepts any non-empty device when no habit device is known yet', () => {
        const reading = readingOf({ deviceModel: 'iPhone 16' });

        expect(comparability.getIssues(reading, '')).toEqual([]);
    });

    it('cumulates every issue in reading order', () => {
        const reading = readingOf({
            dspVersion: 'prosody-dsp@2.1.0',
            spokenMs: 120_000,
            signalToNoiseDb: 5,
            deviceModel: 'iPhone 16',
        });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([
            EncounterComparabilityIssue.OutdatedMeasures,
            EncounterComparabilityIssue.NotEnoughSpeech,
            EncounterComparabilityIssue.NoisyRoom,
            EncounterComparabilityIssue.OtherDevice,
        ]);
    });

    it('accepts the f1eb040d case as comparable', () => {
        const reading = readingOf({
            spokenMs: 570_012,
            hasSufficientVoicedCoverage: true,
            signalToNoiseDb: 67.25,
            deviceModel: 'iPad8,10',
            nbPatientTurns: 195,
        });

        expect(comparability.getIssues(reading, 'iPad8,10')).toEqual([]);
    });

    it('compares a candidate with the current encounter when everything matches', () => {
        expect(comparability.isComparable(readingOf(), readingOf())).toBe(true);
    });

    it('refuses a candidate measured with another model version', () => {
        expect(comparability.isComparable(readingOf({ modelVersion: '2.0.0' }), readingOf())).toBe(false);
    });

    it('refuses a candidate on another device', () => {
        expect(comparability.isComparable(readingOf({ deviceModel: 'iPhone 16' }), readingOf())).toBe(false);
    });

    it('refuses a candidate rejected by the comparability rule', () => {
        expect(comparability.isComparable(readingOf({ dspVersion: 'prosody-dsp@2.1.0' }), readingOf())).toBe(false);
        expect(comparability.isComparable(readingOf({ hasSufficientVoicedCoverage: false }), readingOf())).toBe(false);
        expect(comparability.isComparable(readingOf({ spokenMs: 179_999 }), readingOf())).toBe(false);
        expect(comparability.isComparable(readingOf({ signalToNoiseDb: 5 }), readingOf())).toBe(false);
    });

    it('refuses a candidate when the current encounter itself is not comparable', () => {
        expect(comparability.isComparable(readingOf(), readingOf({ dspVersion: 'prosody-dsp@2.1.0' }))).toBe(false);
        expect(comparability.isComparable(readingOf(), readingOf({ deviceModel: '' }))).toBe(false);
    });

    it('keeps the displayed verdict and the history filter on the same rule', () => {
        const current = readingOf();
        const candidates = [
            readingOf(),
            readingOf({ spokenMs: 120_000, nbPatientTurns: 50 }),
            readingOf({ hasSufficientVoicedCoverage: false }),
            readingOf({ dspVersion: 'prosody-dsp@2.1.0' }),
        ];
        for (const candidate of candidates) {
            const isDisplayedComparable = comparability.getIssues(candidate, current.provenance.deviceModel).length === 0;
            expect(isDisplayedComparable).toBe(comparability.isComparable(candidate, current));
        }
    });
});
