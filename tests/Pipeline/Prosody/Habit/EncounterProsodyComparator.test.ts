/**
 * EncounterProsodyComparator tests: the encounter is placed against the robust
 * habit built from up to the ten comparable encounters strictly before it. The
 * habit activates at five (null bands and missing recent slots below five), the
 * recent marks always keep the last five slots, the persistence requires two
 * consecutive out-of-band encounters, and a joint shift needs persistent measures
 * from at least two distinct acoustic groups.
 */

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import {
    EncounterComparability,
    EncounterComparabilityIssue,
    EncounterProsodyComparator,
    EncounterProsodyMeasurement,
    EncounterTimeline,
    MeasureHabitComparator,
    MeasureProvenance,
    MeasureTrendKind,
    PauseInterval,
    PatientHabitHistoryLoader,
    ProsodyAggregate,
    ProsodyMeasureGroup,
    ProsodyMeasureKind,
    ProsodyStep,
    ProsodyTrack,
    ProsodyTrackSet,
    RecentMark,
    ShiftDirection,
    TurnCoverage,
} from '@/Pipeline';
import type { EncounterProsodyMeasurementLoader } from '@/Pipeline/Prosody/Reading/EncounterProsodyMeasurementLoader';

import type { EncounterRepository } from '@/Repository/EncounterRepository';

dayjs.extend(utc);

const BASE = dayjs.utc('2026-01-01T10:00:00Z');

const encounterOf = (uuid: string, dayOffset: number, patientId: string | null = 'patient-1'): Encounter =>
    new Encounter({ therapistId: 'therapist-1',
        uuid,
        patientId,
        createdAt: BASE.add(dayOffset, 'day'),
        totalDuration: 600_000,
    });

const readingOf = (
    values: Partial<Record<ProsodyMeasureKind, number>>,
    overrides: {
        spokenMs?: number;
        nbPatientTurns?: number;
        nbVoicedPatientTurns?: number;
        hasSufficientVoicedCoverage?: boolean;
        signalToNoiseDb?: number | null;
        deviceModel?: string;
        longPauses?: readonly PauseInterval[];
    } = {},
): EncounterProsodyMeasurement =>
    new EncounterProsodyMeasurement(
        new ProsodyAggregate(
            new Map(Object.entries(values) as [ProsodyMeasureKind, number][]),
            null,
            overrides.longPauses ?? [],
        ),
        [],
        new EncounterTimeline(600_000, overrides.spokenMs ?? 300_000),
        new TurnCoverage(
            overrides.nbPatientTurns ?? 20,
            overrides.nbVoicedPatientTurns ?? 20,
            0,
            overrides.hasSufficientVoicedCoverage ?? true,
        ),
        new MeasureProvenance(
            ProsodyStep.DSP_VERSION,
            '1.0.0',
            overrides.signalToNoiseDb === undefined ? 20 : overrides.signalToNoiseDb,
            overrides.deviceModel ?? 'Pixel 10a',
        ),
        new ProsodyTrackSet(
            new ProsodyTrack([200, 200], 180, 220),
            new ProsodyTrack([120], 0, 140),
            new ProsodyTrack([-25], -30, -20),
        ),
        null,
    );

const makeAnalysis = (
    encounters: readonly Encounter[],
    readings: ReadonlyMap<string, EncounterProsodyMeasurement>,
    qualityByEncounterId?: (encounterId: string) => EncounterAcousticQuality,
): { comparator: EncounterProsodyComparator; read: jest.Mock } => {
    const read = jest.fn(async (encounter: Encounter) => readings.get(encounter.getUuid()) as EncounterProsodyMeasurement);
    const measurementLoader = { load: read } as unknown as EncounterProsodyMeasurementLoader;
    const qualityOf = (encounterId: string): EncounterAcousticQuality =>
        qualityByEncounterId?.(encounterId) ??
        new EncounterAcousticQuality({ encounterId, signalToNoiseDb: 20, deviceModel: 'Pixel 10a' });
    const byNewestFirst = [...encounters].sort(
        (first, second) => second.getCreatedAt().valueOf() - first.getCreatedAt().valueOf(),
    );
    const isComparableQualityOf = (encounter: Encounter, minSignalToNoiseDb: number): boolean => {
        const quality = qualityOf(encounter.getUuid());
        const signalToNoiseDb = quality.getSignalToNoiseDb();

        return signalToNoiseDb !== null && signalToNoiseDb >= minSignalToNoiseDb && quality.getDeviceModel() !== '';
    };
    const findComparableHistory = jest.fn(
        async (patientUuid: string, before: { valueOf(): number }, deviceModel: string, minSignalToNoiseDb: number) =>
            byNewestFirst.filter(
                (encounter) =>
                    encounter.getPatientId() === patientUuid &&
                    encounter.getCreatedAt().valueOf() < before.valueOf() &&
                    qualityOf(encounter.getUuid()).getDeviceModel() === deviceModel &&
                    isComparableQualityOf(encounter, minSignalToNoiseDb),
            ),
    );
    const findMostRecentComparableDeviceModel = jest.fn(
        async (patientUuid: string, before: { valueOf(): number }, minSignalToNoiseDb: number) => {
            for (const encounter of byNewestFirst) {
                if (
                    encounter.getPatientId() === patientUuid &&
                    encounter.getCreatedAt().valueOf() < before.valueOf() &&
                    isComparableQualityOf(encounter, minSignalToNoiseDb)
                ) {
                    return qualityOf(encounter.getUuid()).getDeviceModel();
                }
            }

            return '';
        },
    );
    const habitHistoryLoader = new PatientHabitHistoryLoader(
        { findComparableHistory, findMostRecentComparableDeviceModel } as unknown as EncounterRepository,
        measurementLoader,
        new EncounterComparability(),
    );

    return {
        comparator: new EncounterProsodyComparator(
            measurementLoader,
            habitHistoryLoader,
            new MeasureHabitComparator(),
            new EncounterComparability(),
        ),
        read,
    };
};

const addHistory = (
    encounters: Encounter[],
    readings: Map<string, EncounterProsodyMeasurement>,
    valuesByIndex: readonly Partial<Record<ProsodyMeasureKind, number>>[],
): void => {
    valuesByIndex.forEach((values, index) => {
        const uuid = `before-${index + 1}`;
        encounters.push(encounterOf(uuid, index + 1));
        readings.set(uuid, readingOf(values));
    });
};

const measureOf = (voice: Awaited<ReturnType<EncounterProsodyComparator['compare']>>, kind: ProsodyMeasureKind) => {
    const measure = voice.measures.find((candidate) => candidate.kind === kind);
    if (measure == null) {
        throw new Error(`missing measure ${kind}`);
    }

    return measure;
};

describe('EncounterProsodyComparator', () => {
    it('keeps the habit in construction when no earlier encounter exists', async () => {
        const current = encounterOf('current', 20);
        const readings = new Map([
            [
                'current',
                readingOf(
                    { [ProsodyMeasureKind.MedianPitch]: 180, [ProsodyMeasureKind.ArticulationRate]: 120 },
                    { spokenMs: 185_000 },
                ),
            ],
        ]);
        const { comparator } = makeAnalysis([current], readings);

        const voice = await comparator.compare(current);

        expect(voice.status.nbComparableEncounters).toBe(0);
        expect(voice.status.getNbMissing()).toBe(5);
        expect(voice.status.hasHabit()).toBe(false);
        expect(voice.status.spokenMinutes).toBe(3);
        expect(voice.status.hasSufficientVoicedCoverage).toBe(true);
        expect(voice.measures.map((measure) => measure.kind)).toEqual([
            ProsodyMeasureKind.ArticulationRate,
            ProsodyMeasureKind.MedianPitch,
        ]);
        for (const measure of voice.measures) {
            expect(measure.habit).toBeNull();
            expect(measure.recent).toEqual(new Array(5).fill(RecentMark.Missing));
            expect(measure.trend).toBeNull();
        }
        expect(voice.tracks.pitch.hasBand()).toBe(false);
        expect(voice.session.durationMs).toBe(600_000);
    });

    it('hands the counted long pauses of the encounter to the session context', async () => {
        const current = encounterOf('current', 12);
        const pauses = [new PauseInterval(10_000, 13_500), new PauseInterval(60_000, 63_000)];
        const readings = new Map([
            ['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 180 }, { longPauses: pauses })],
        ]);
        const { comparator } = makeAnalysis([current], readings);

        const voice = await comparator.compare(current);

        expect(voice.session.longPauses).toEqual(pauses);
    });

    it('carries the encounter signal-to-noise ratio and device into the report', async () => {
        const current = encounterOf('current', 20);
        const readings = new Map([
            [
                'current',
                readingOf(
                    { [ProsodyMeasureKind.MedianPitch]: 180 },
                    { signalToNoiseDb: 18, deviceModel: 'Pixel 10a' },
                ),
            ],
        ]);
        const { comparator } = makeAnalysis([current], readings);

        const voice = await comparator.compare(current);

        expect(voice.recording.signalToNoiseDb).toBe(18);
        expect(voice.recording.deviceModel).toBe('Pixel 10a');
        expect(voice.recording.habitDeviceModel).toBe('');
        expect(voice.comparabilityIssues).toEqual([]);
    });

    it('reports the history device when the current encounter changed device', async () => {
        const current = encounterOf('current', 20);
        const readings = new Map([
            [
                'current',
                readingOf(
                    { [ProsodyMeasureKind.MedianPitch]: 180 },
                    { signalToNoiseDb: 22, deviceModel: 'iPhone 16' },
                ),
            ],
        ]);
        const encounters = [current];
        const readingsById = new Map(readings);
        addHistory(encounters, readingsById, [{ [ProsodyMeasureKind.MedianPitch]: 175 }]);
        const { comparator } = makeAnalysis(encounters, readingsById, (encounterId) =>
            encounterId === 'current'
                ? new EncounterAcousticQuality({ encounterId, signalToNoiseDb: 22, deviceModel: 'iPhone 16' })
                : new EncounterAcousticQuality({ encounterId, signalToNoiseDb: 20, deviceModel: 'Pixel 10a' }),
        );

        const voice = await comparator.compare(current);

        expect(voice.status.nbComparableEncounters).toBe(0);
        expect(voice.recording.deviceModel).toBe('iPhone 16');
        expect(voice.recording.habitDeviceModel).toBe('Pixel 10a');
        expect(voice.comparabilityIssues).toContain(EncounterComparabilityIssue.OtherDevice);
    });

    it('fills the recent slots with missing ones while the habit is building', async () => {
        const current = encounterOf('current', 20);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 999 })],
        ]);
        addHistory(encounters, readings, [
            { [ProsodyMeasureKind.MedianPitch]: 180 },
            { [ProsodyMeasureKind.MedianPitch]: 185 },
            { [ProsodyMeasureKind.MedianPitch]: 190 },
        ]);
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);

        expect(voice.status.nbComparableEncounters).toBe(3);
        expect(voice.status.getNbMissing()).toBe(2);
        expect(voice.status.hasHabit()).toBe(false);
        expect(pitch.habit).toBeNull();
        expect(pitch.recent).toEqual([
            RecentMark.Missing,
            RecentMark.Missing,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
        ]);
        expect(pitch.trend).toBeNull();
        expect(pitch.isOutOfHabit()).toBe(false);
    });

    it('activates the habit at five encounters with k(5) and five recent marks', async () => {
        const current = encounterOf('current', 20);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 300 })],
        ]);
        addHistory(
            encounters,
            readings,
            [100, 105, 110, 115, 120].map((value) => ({ [ProsodyMeasureKind.MedianPitch]: value })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);

        expect(voice.status.nbComparableEncounters).toBe(5);
        expect(voice.status.getNbMissing()).toBe(0);
        expect(voice.status.hasHabit()).toBe(true);
        expect(pitch.habit?.median).toBe(110);
        expect(pitch.habit?.typicalSpread).toBeCloseTo(1.4826 * 5, 6);
        expect(pitch.habit?.low).toBeCloseTo(110 - 6.7 * 1.4826 * 5, 6);
        expect(pitch.habit?.high).toBeCloseTo(110 + 6.7 * 1.4826 * 5, 6);
        expect(pitch.recent).toEqual(new Array(5).fill(RecentMark.InRange));
        expect(pitch.isOutOfHabit()).toBe(true);
        expect(pitch.trend).toBeNull();
        expect(voice.tracks.pitch.hasBand()).toBe(true);
    });

    it('builds the robust habit from the ten anterior encounters and raises the joint shift', async () => {
        const current = encounterOf('current', 20);
        const pitchValues = [100, 110, 120, 130, 140, 150, 160, 170, 180, 290];
        const paceValues = [80, 85, 90, 95, 100, 105, 110, 115, 120, 260];
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            [
                'current',
                readingOf(
                    {
                        [ProsodyMeasureKind.MedianPitch]: 300,
                        [ProsodyMeasureKind.ArticulationRate]: 300,
                        [ProsodyMeasureKind.TalkTime]: 50,
                    },
                    { spokenMs: 185_000 },
                ),
            ],
        ]);
        addHistory(
            encounters,
            readings,
            pitchValues.map((pitch, index) => ({
                [ProsodyMeasureKind.MedianPitch]: pitch,
                [ProsodyMeasureKind.ArticulationRate]: paceValues[index] as number,
                [ProsodyMeasureKind.TalkTime]: 50,
            })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);
        const pace = measureOf(voice, ProsodyMeasureKind.ArticulationRate);

        expect(voice.status.nbComparableEncounters).toBe(10);
        expect(voice.status.hasHabit()).toBe(true);
        expect(pitch.value).toBe(300);
        expect(pitch.habit?.median).toBe(145);
        expect(pitch.habit?.typicalSpread).toBeCloseTo(1.4826 * 25, 6);
        expect(pitch.habit?.low).toBeCloseTo(145 - 3.7 * 1.4826 * 25, 6);
        expect(pitch.habit?.high).toBeCloseTo(145 + 3.7 * 1.4826 * 25, 6);
        expect(pitch.recent).toEqual([
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.OutOfRange,
        ]);
        expect(pitch.trend?.kind).toBe(MeasureTrendKind.Above);
        expect(pitch.trend?.nbEncounters).toBe(2);
        expect(pitch.trend?.isPersistent()).toBe(true);
        expect(pitch.isOutOfHabit()).toBe(true);
        expect(pitch.getExcess()).toBeCloseTo(300 - (145 + 3.7 * 1.4826 * 25), 6);
        expect(pitch.getRobustZScore()).toBeCloseTo((300 - 145) / (1.4826 * 25), 6);
        expect(pace.habit?.high).toBeCloseTo(102.5 + 3.7 * 1.4826 * 12.5, 6);
        expect(pace.trend?.kind).toBe(MeasureTrendKind.Above);
        expect(pace.trend?.nbEncounters).toBe(2);
        expect(voice.session.talkTimePercent).toBe(50);
        expect(voice.tracks.pitch.hasBand()).toBe(true);
        expect(voice.tracks.pitch.bandLows).toHaveLength(2);
        expect(voice.tracks.pitch.bandLows[0]).toBeCloseTo(145 - 3.7 * 1.4826 * 25, 6);
        expect(voice.tracks.pitch.bandHighs[0]).toBeCloseTo(145 + 3.7 * 1.4826 * 25, 6);
    });

    it('ignores a non-comparable encounter when counting the habit', async () => {
        const current = encounterOf('current', 20);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 300 })],
        ]);
        addHistory(
            encounters,
            readings,
            new Array(4).fill({ [ProsodyMeasureKind.MedianPitch]: 180 }),
        );
        encounters.push(encounterOf('too-short', 10));
        readings.set(
            'too-short',
            readingOf(
                { [ProsodyMeasureKind.MedianPitch]: 180 },
                { spokenMs: 10_000, nbPatientTurns: 3, nbVoicedPatientTurns: 3 },
            ),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);

        expect(voice.status.nbComparableEncounters).toBe(4);
        expect(voice.status.hasHabit()).toBe(false);
        expect(voice.status.getNbMissing()).toBe(1);
        expect(pitch.habit).toBeNull();
        expect(pitch.recent).toEqual([
            RecentMark.Missing,
            ...new Array(4).fill(RecentMark.InRange),
        ]);
    });

    it('leaves a measure without any history sample without habit', async () => {
        const current = encounterOf('current', 20);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            [
                'current',
                readingOf({ [ProsodyMeasureKind.MedianPitch]: 180, [ProsodyMeasureKind.ArticulationRate]: 120 }),
            ],
        ]);
        addHistory(
            encounters,
            readings,
            Array.from({ length: 10 }, (_, index) => ({ [ProsodyMeasureKind.MedianPitch]: 100 + index * 10 })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);
        const pace = measureOf(voice, ProsodyMeasureKind.ArticulationRate);

        expect(voice.status.hasHabit()).toBe(true);
        expect(pitch.habit).not.toBeNull();
        expect(pace.habit).toBeNull();
        expect(pace.recent).toEqual(new Array(5).fill(RecentMark.Missing));
        expect(pace.trend).toBeNull();
        expect(voice.measures.map((measure) => measure.kind)).toEqual([
            ProsodyMeasureKind.ArticulationRate,
            ProsodyMeasureKind.MedianPitch,
        ]);
    });

    it('exposes only the habit-monitored measures and carries talk time as context', async () => {
        const current = encounterOf('current', 20);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            [
                'current',
                readingOf({
                    [ProsodyMeasureKind.HighFrequencyEnergyRatio]: -12,
                    [ProsodyMeasureKind.ArticulationRate]: 5,
                    [ProsodyMeasureKind.VoicePeriodicity]: 9,
                    [ProsodyMeasureKind.LongPauses]: 1,
                    [ProsodyMeasureKind.MedianPitch]: 180,
                    [ProsodyMeasureKind.PitchVariability]: 3,
                    [ProsodyMeasureKind.RelativeIntensity]: 99,
                    [ProsodyMeasureKind.TurnLength]: 99,
                    [ProsodyMeasureKind.ResponseDelay]: 99,
                    [ProsodyMeasureKind.TalkTime]: 63,
                }),
            ],
        ]);
        addHistory(
            encounters,
            readings,
            Array.from({ length: 6 }, () => ({ [ProsodyMeasureKind.MedianPitch]: 180 })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);

        expect(voice.measures.map((measure) => measure.kind)).toEqual([
            ProsodyMeasureKind.HighFrequencyEnergyRatio,
            ProsodyMeasureKind.ArticulationRate,
            ProsodyMeasureKind.VoicePeriodicity,
            ProsodyMeasureKind.LongPauses,
            ProsodyMeasureKind.MedianPitch,
            ProsodyMeasureKind.PitchVariability,
        ]);
        expect(voice.session.talkTimePercent).toBe(63);
    });

    it('does not flag a single out-of-band encounter as persistent', async () => {
        const current = encounterOf('current', 20);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 300 })],
        ]);
        addHistory(
            encounters,
            readings,
            Array.from({ length: 10 }, (_, index) => ({ [ProsodyMeasureKind.MedianPitch]: 100 + index * 10 })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);

        expect(pitch.isOutOfHabit()).toBe(true);
        expect(pitch.trend).toBeNull();
    });

    it('blocks the joint shift when two persistent measures share the same group', async () => {
        const current = encounterOf('current', 20);
        const temporalValues = [80, 85, 90, 95, 100, 105, 110, 115, 120, 260];
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            [
                'current',
                readingOf({ [ProsodyMeasureKind.ArticulationRate]: 300, [ProsodyMeasureKind.LongPauses]: 300 }),
            ],
        ]);
        addHistory(
            encounters,
            readings,
            temporalValues.map((value) => ({
                [ProsodyMeasureKind.ArticulationRate]: value,
                [ProsodyMeasureKind.LongPauses]: value,
            })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const pace = measureOf(voice, ProsodyMeasureKind.ArticulationRate);
        const longPauses = measureOf(voice, ProsodyMeasureKind.LongPauses);

        expect(pace.trend).not.toBeNull();
        expect(longPauses.trend).not.toBeNull();
    });

    it('triggers the joint shift across distinct groups even in opposite directions', async () => {
        const current = encounterOf('current', 20);
        const pitchVariabilityValues = [20, 21, 22, 23, 24, 25, 26, 27, 28, 5];
        const longPauseValues = [10, 11, 12, 13, 14, 15, 16, 17, 18, 30];
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            [
                'current',
                readingOf({
                    [ProsodyMeasureKind.PitchVariability]: 5,
                    [ProsodyMeasureKind.LongPauses]: 35,
                }),
            ],
        ]);
        addHistory(
            encounters,
            readings,
            pitchVariabilityValues.map((pitchVariability, index) => ({
                [ProsodyMeasureKind.PitchVariability]: pitchVariability,
                [ProsodyMeasureKind.LongPauses]: longPauseValues[index] as number,
            })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const pitchVariability = measureOf(voice, ProsodyMeasureKind.PitchVariability);
        const longPauses = measureOf(voice, ProsodyMeasureKind.LongPauses);

        expect(pitchVariability.trend?.kind).toBe(MeasureTrendKind.Below);
        expect(longPauses.trend?.kind).toBe(MeasureTrendKind.Above);
    });

    it('arms a long-pauses band on an identical zero history through the minimum spread floor', async () => {
        const current = encounterOf('current', 20);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf({ [ProsodyMeasureKind.LongPauses]: 0.3 })],
        ]);
        addHistory(
            encounters,
            readings,
            Array.from({ length: 6 }, () => ({ [ProsodyMeasureKind.LongPauses]: 0 })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const longPauses = measureOf(voice, ProsodyMeasureKind.LongPauses);

        expect(longPauses.habit).not.toBeNull();
        expect(longPauses.habit?.typicalSpread).toBe(0.1);
        expect(longPauses.isOutOfHabit()).toBe(false);
    });

    it('flags a long-pauses value beyond the floored band', async () => {
        const current = encounterOf('current', 20);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf({ [ProsodyMeasureKind.LongPauses]: 1 })],
        ]);
        addHistory(
            encounters,
            readings,
            Array.from({ length: 6 }, () => ({ [ProsodyMeasureKind.LongPauses]: 0 })),
        );
        const { comparator } = makeAnalysis(encounters, readings);

        const voice = await comparator.compare(current);
        const longPauses = measureOf(voice, ProsodyMeasureKind.LongPauses);

        expect(longPauses.habit).not.toBeNull();
        expect(longPauses.isOutOfHabit()).toBe(true);
    });

    it('never asks the history loader for any reading of the current encounter twice', async () => {
        const current = encounterOf('current', 20);
        const readings = new Map([['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 180 })]]);
        const { comparator, read } = makeAnalysis([current], readings);

        await comparator.compare(current);

        expect(read).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledWith(current);
    });
});
