/**
 * VoiceRegisterClassifier tests: the cascade files each turn by tempo, pauses
 * and modulation, short or unreadable turns are excluded, a turn without
 * modulation reads mixed, and the low-regularity badge overlays without ever
 * becoming a register.
 */

import { ProsodyMeasurePolicy, VoiceRegisterClassifier, VoiceRegisterUnitInput } from '@/Pipeline';

const classifier = (): VoiceRegisterClassifier => new VoiceRegisterClassifier(ProsodyMeasurePolicy.default());

const unitOf = (
    overrides: {
        phonationMs?: number;
        nbSyllables?: number | null;
        pauseDurationsMs?: readonly number[];
        pitchVariabilitySt?: number | null;
        voicePeriodicityDb?: number | null;
    } = {},
): VoiceRegisterUnitInput =>
    new VoiceRegisterUnitInput(
        overrides.phonationMs ?? 10_000,
        overrides.nbSyllables === undefined ? 45 : overrides.nbSyllables,
        overrides.pauseDurationsMs ?? [],
        overrides.pitchVariabilitySt === undefined ? 2.5 : overrides.pitchVariabilitySt,
        overrides.voicePeriodicityDb === undefined ? 10 : overrides.voicePeriodicityDb,
    );

describe('VoiceRegisterClassifier', () => {
    it('files a mid-tempo, mid-modulation turn as fluent', () => {
        const distribution = classifier().classify([unitOf()]);

        expect(distribution?.fluentPercent).toBe(100);
        expect(distribution?.classification.nbClassifiedTurns).toBe(1);
        expect(distribution?.classification.nbExcludedTurns).toBe(0);
    });

    it('files a fast and varied turn as activated', () => {
        const distribution = classifier().classify([unitOf({ nbSyllables: 65, pitchVariabilitySt: 4 })]);

        expect(distribution?.activatedPercent).toBe(100);
    });

    it('files a pause-dominated turn as fragmented before every other register', () => {
        const distribution = classifier().classify([
            unitOf({ phonationMs: 8_000, nbSyllables: 56, pitchVariabilitySt: 4, pauseDurationsMs: [6_000] }),
        ]);

        expect(distribution?.fragmentedPercent).toBe(100);
        expect(distribution?.activatedPercent).toBe(0);
    });

    it('ignores micro-pauses below the real-pause floor in the pause share', () => {
        const distribution = classifier().classify([
            unitOf({ nbSyllables: 70, pitchVariabilitySt: 4, pauseDurationsMs: [100, 100, 100] }),
        ]);

        expect(distribution?.activatedPercent).toBe(100);
    });

    it('files a slow turn as slow, by tempo alone', () => {
        const distribution = classifier().classify([unitOf({ nbSyllables: 25 })]);

        expect(distribution?.slowPercent).toBe(100);
    });

    it('files a flat turn with pauses as slow even at mid tempo', () => {
        const distribution = classifier().classify([
            unitOf({ phonationMs: 7_000, nbSyllables: 32, pitchVariabilitySt: 1.2, pauseDurationsMs: [3_000] }),
        ]);

        expect(distribution?.slowPercent).toBe(100);
    });

    it('reads a turn without modulation measure as mixed', () => {
        const distribution = classifier().classify([unitOf({ pitchVariabilitySt: null })]);

        expect(distribution?.mixedPercent).toBe(100);
        expect(distribution?.classification.nbMixedTurns).toBe(1);
        expect(distribution?.classification.nbClassifiedTurns).toBe(0);
    });

    it('excludes turns under 500 ms of phonation and turns without a syllable count', () => {
        const distribution = classifier().classify([
            unitOf({ phonationMs: 400, nbSyllables: 2 }),
            unitOf({ nbSyllables: null }),
            unitOf(),
        ]);

        expect(distribution?.classification.nbExcludedTurns).toBe(2);
        expect(distribution?.fluentPercent).toBe(100);
    });

    it('returns null when every turn is excluded', () => {
        expect(classifier().classify([unitOf({ phonationMs: 300, nbSyllables: 1 })])).toBeNull();
        expect(classifier().classify([])).toBeNull();
    });

    it('shares the phonation time between registers by duration', () => {
        const distribution = classifier().classify([
            unitOf(),
            unitOf({ phonationMs: 30_000, nbSyllables: 195, pitchVariabilitySt: 4 }),
        ]);

        expect(distribution?.fluentPercent).toBeCloseTo(25, 6);
        expect(distribution?.activatedPercent).toBeCloseTo(75, 6);
        expect(distribution?.classification.nbClassifiedTurns).toBe(2);
    });

    it('badges a weighted-median periodicity below the threshold, without making it a register', () => {
        const distribution = classifier().classify([
            unitOf({ phonationMs: 30_000, nbSyllables: 135, voicePeriodicityDb: 7 }),
            unitOf({ voicePeriodicityDb: 12 }),
        ]);

        expect(distribution?.hasLowVoiceRegularity).toBe(true);
        expect(distribution?.fluentPercent).toBe(100);
    });

    it('does not badge when the periodicity is comfortable or unknown', () => {
        expect(classifier().classify([unitOf({ voicePeriodicityDb: 10 })])?.hasLowVoiceRegularity).toBe(false);
        expect(classifier().classify([unitOf({ voicePeriodicityDb: null })])?.hasLowVoiceRegularity).toBe(false);
    });
});
