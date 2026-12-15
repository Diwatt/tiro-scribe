/**
 * EncounterProsodyAssembler tests: the encounter is placed against the habit
 * built from the five comparable encounters strictly before it. Below five the
 * habit stays in construction (null bands, missing recent slots), at five the
 * bands come from the ANTERIOR encounters only (the current anomaly never
 * dilutes its own baseline), the trends and simultaneous shifts follow the
 * recent out-of-band streaks, and a measure with no sample is absent.
 */

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import {
    EncounterProsodyAssembler,
    EncounterProsodyReading,
    MeasureTrendKind,
    PatientProsodyBaselineLoader,
    RecentMark,
    ShiftDirection,
    ProsodyMeasureKind,
    ProsodyTrack,
} from '@/Pipeline';
import type { EncounterProsodyReadingLoader } from '@/Pipeline/Prosody/EncounterProsodyReadingLoader';
import type { EncounterRepository } from '@/Repository/EncounterRepository';

dayjs.extend(utc);

const BASE = dayjs.utc('2026-01-01T10:00:00Z');

const encounterOf = (uuid: string, dayOffset: number, patientId: string | null = 'patient-1'): Encounter =>
    new Encounter({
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
    } = {},
): EncounterProsodyReading =>
    new EncounterProsodyReading(
        new Map(Object.entries(values) as [ProsodyMeasureKind, number][]),
        [],
        overrides.spokenMs ?? 300_000,
        overrides.nbPatientTurns ?? 20,
        overrides.nbVoicedPatientTurns ?? 20,
        0,
        null,
        overrides.hasSufficientVoicedCoverage ?? true,
        'prosody-dsp@1.0.0',
        '1.0.0',
        new ProsodyTrack([200, 200], 180, 220),
        new ProsodyTrack([120], 0, 140),
        new ProsodyTrack([-25], -30, -20),
        600_000,
    );

const makeAnalysis = (
    encounters: readonly Encounter[],
    readings: ReadonlyMap<string, EncounterProsodyReading>,
): { assembler: EncounterProsodyAssembler; read: jest.Mock } => {
    const read = jest.fn(async (encounter: Encounter) => readings.get(encounter.getUuid()) as EncounterProsodyReading);
    const findByPatient = jest.fn(async (): Promise<Encounter[]> =>
        [...encounters].sort((first, second) => second.getCreatedAt().valueOf() - first.getCreatedAt().valueOf()),
    );
    const readingLoader = { read } as unknown as EncounterProsodyReadingLoader;
    const baselineLoader = new PatientProsodyBaselineLoader(
        { findByPatient } as unknown as EncounterRepository,
        readingLoader,
    );

    return { assembler: new EncounterProsodyAssembler(readingLoader, baselineLoader), read };
};

const measureOf = (voice: Awaited<ReturnType<EncounterProsodyAssembler['assemble']>>, kind: ProsodyMeasureKind) => {
    const measure = voice.measures.find((candidate) => candidate.kind === kind);
    if (measure == null) {
        throw new Error(`missing measure ${kind}`);
    }

    return measure;
};

describe('EncounterProsodyAssembler', () => {
    it('keeps the habit in construction when no earlier encounter exists', async () => {
        const current = encounterOf('current', 10);
        const readings = new Map([['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 180, [ProsodyMeasureKind.Pace]: 120 }, { spokenMs: 185_000 })]]);
        const { assembler } = makeAnalysis([current], readings);

        const voice = await assembler.assemble(current);

        expect(voice.status.nbComparableEncounters).toBe(0);
        expect(voice.status.getNbMissing()).toBe(5);
        expect(voice.status.hasHabit()).toBe(false);
        expect(voice.status.spokenMinutes).toBe(3);
        expect(voice.status.hasSufficientVoicedCoverage).toBe(true);
        expect(voice.measures.map((measure) => measure.kind)).toEqual([ProsodyMeasureKind.MedianPitch, ProsodyMeasureKind.Pace]);
        for (const measure of voice.measures) {
            expect(measure.habit).toBeNull();
            expect(measure.recent).toEqual([
                RecentMark.Missing,
                RecentMark.Missing,
                RecentMark.Missing,
                RecentMark.Missing,
                RecentMark.Missing,
            ]);
            expect(measure.trend).toBeNull();
        }
        expect(voice.jointShift).toBeNull();
        expect(voice.pitch.hasBand()).toBe(false);
        expect(voice.durationMinutes).toBe(10);
        expect(voice.getNbOutOfHabit()).toBe(0);
        expect(voice.getNbPersistent()).toBe(0);
    });

    it('fills the recent slots with missing ones while the habit is building', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current, encounterOf('p3', 3), encounterOf('p2', 2), encounterOf('p1', 1)];
        const readings = new Map<string, EncounterProsodyReading>([
            ['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 999 })],
            ['p1', readingOf({ [ProsodyMeasureKind.MedianPitch]: 180 })],
            ['p2', readingOf({ [ProsodyMeasureKind.MedianPitch]: 185 })],
            ['p3', readingOf({ [ProsodyMeasureKind.MedianPitch]: 190 })],
        ]);
        const { assembler } = makeAnalysis(encounters, readings);

        const voice = await assembler.assemble(current);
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

    it('builds the habit from the five anterior encounters only and raises the simultaneous shift', async () => {
        const current = encounterOf('current', 10);
        const pitchValues = [100, 105, 110, 115, 120];
        const paceValues = [80, 85, 90, 95, 100];
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyReading>([
            ['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 300, [ProsodyMeasureKind.Pace]: 300, [ProsodyMeasureKind.TalkTime]: 50 }, { spokenMs: 185_000 })],
        ]);
        for (let index = 0; index < 5; index++) {
            const uuid = `before-${index + 1}`;
            encounters.push(encounterOf(uuid, index + 1));
            readings.set(
                uuid,
                readingOf({
                    [ProsodyMeasureKind.MedianPitch]: pitchValues[index] as number,
                    [ProsodyMeasureKind.Pace]: paceValues[index] as number,
                    [ProsodyMeasureKind.TalkTime]: 50,
                }),
            );
        }
        const { assembler } = makeAnalysis(encounters, readings);

        const voice = await assembler.assemble(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);
        const pace = measureOf(voice, ProsodyMeasureKind.Pace);
        const talkTime = measureOf(voice, ProsodyMeasureKind.TalkTime);

        expect(voice.status.nbComparableEncounters).toBe(5);
        expect(voice.status.hasHabit()).toBe(true);
        expect(pitch.value).toBe(300);
        expect(pitch.habit?.low).toBeCloseTo(101, 6);
        expect(pitch.habit?.median).toBe(110);
        expect(pitch.habit?.high).toBeCloseTo(119, 6);
        expect(pitch.recent).toEqual([
            RecentMark.OutOfRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.OutOfRange,
        ]);
        expect(pitch.trend?.kind).toBe(MeasureTrendKind.Above);
        expect(pitch.trend?.nbEncounters).toBe(2);
        expect(pitch.trend?.isPersistent()).toBe(true);
        expect(pitch.isOutOfHabit()).toBe(true);
        expect(pitch.getExcess()).toBeCloseTo(300 - 119, 6);
        expect(pace.habit?.high).toBeCloseTo(99, 6);
        expect(pace.trend?.kind).toBe(MeasureTrendKind.Above);
        expect(pace.trend?.nbEncounters).toBe(2);
        expect(talkTime.habit?.low).toBe(50);
        expect(talkTime.habit?.high).toBe(50);
        expect(talkTime.recent.every((mark) => mark === RecentMark.InRange)).toBe(true);
        expect(talkTime.trend).toBeNull();
        expect(talkTime.isOutOfHabit()).toBe(false);
        expect(voice.jointShift?.nbEncounters).toBe(2);
        expect(voice.jointShift?.measures.map((shifted) => shifted.kind)).toEqual([
            ProsodyMeasureKind.MedianPitch,
            ProsodyMeasureKind.Pace,
        ]);
        expect(voice.jointShift?.measures.every((shifted) => shifted.direction === ShiftDirection.Up)).toBe(true);
        expect(voice.pitch.hasBand()).toBe(true);
        expect(voice.pitch.bandLows).toEqual([101, 101]);
        expect(voice.pitch.bandHighs).toEqual([119, 119]);
        expect(voice.getNbOutOfHabit()).toBe(2);
        expect(voice.getNbPersistent()).toBe(2);
    });

    it('ignores a non-comparable encounter when counting the habit', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyReading>([['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 300 })]]);
        for (let index = 0; index < 4; index++) {
            const uuid = `before-${index + 1}`;
            encounters.push(encounterOf(uuid, index + 1));
            readings.set(uuid, readingOf({ [ProsodyMeasureKind.MedianPitch]: 180 }));
        }
        encounters.push(encounterOf('too-short', 9));
        readings.set('too-short', readingOf({ [ProsodyMeasureKind.MedianPitch]: 180 }, { spokenMs: 10_000, nbPatientTurns: 3, nbVoicedPatientTurns: 3 }));
        const { assembler } = makeAnalysis(encounters, readings);

        const voice = await assembler.assemble(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);

        expect(voice.status.nbComparableEncounters).toBe(4);
        expect(voice.status.hasHabit()).toBe(false);
        expect(voice.status.getNbMissing()).toBe(1);
        expect(pitch.habit).toBeNull();
        expect(pitch.recent).toEqual([
            RecentMark.Missing,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
        ]);
    });

    it('leaves a measure without any baseline sample without habit', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current];
        const readings = new Map<string, EncounterProsodyReading>([
            ['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 180, [ProsodyMeasureKind.Pace]: 120 })],
        ]);
        for (let index = 0; index < 5; index++) {
            const uuid = `before-${index + 1}`;
            encounters.push(encounterOf(uuid, index + 1));
            readings.set(uuid, readingOf({ [ProsodyMeasureKind.MedianPitch]: 180 }));
        }
        const { assembler } = makeAnalysis(encounters, readings);

        const voice = await assembler.assemble(current);
        const pitch = measureOf(voice, ProsodyMeasureKind.MedianPitch);
        const pace = measureOf(voice, ProsodyMeasureKind.Pace);

        expect(voice.status.hasHabit()).toBe(true);
        expect(pitch.habit).not.toBeNull();
        expect(pace.habit).toBeNull();
        expect(pace.recent).toEqual([
            RecentMark.Missing,
            RecentMark.Missing,
            RecentMark.Missing,
            RecentMark.Missing,
            RecentMark.Missing,
        ]);
        expect(pace.trend).toBeNull();
        expect(voice.measures.map((measure) => measure.kind)).toEqual([
            ProsodyMeasureKind.MedianPitch,
            ProsodyMeasureKind.Pace,
        ]);
    });

    it('never asks the baseline loader for any reading of the current encounter twice', async () => {
        const current = encounterOf('current', 10);
        const readings = new Map([['current', readingOf({ [ProsodyMeasureKind.MedianPitch]: 180 })]]);
        const { assembler, read } = makeAnalysis([current], readings);

        await assembler.assemble(current);

        expect(read).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledWith(current);
    });
});
