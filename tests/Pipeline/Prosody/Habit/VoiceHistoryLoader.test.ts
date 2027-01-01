/**
 * VoiceHistoryLoader tests: the reference encounter's patient series up to it,
 * oldest first, with one point per encounter and measure, excluded encounters
 * and their reason, and the same habit band as the encounter analysis.
 */

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import {
    EncounterComparability,
    EncounterComparabilityIssue,
    EncounterProsodyMeasurement,
    EncounterTimeline,
    HabitStatus,
    MeasureHabitComparator,
    MeasureProvenance,
    PatientHabitHistoryLoader,
    ProsodyAggregate,
    ProsodyMeasureKind,
    ProsodyStep,
    ProsodyTrack,
    ProsodyTrackSet,
    TurnCoverage,
    VoiceHistoryLoader,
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

const qualityOf = (encounterId: string, signalToNoiseDb: number | null = 20, deviceModel = 'Pixel 10a'): EncounterAcousticQuality =>
    new EncounterAcousticQuality({ encounterId, signalToNoiseDb, deviceModel });

const readingOf = (
    marker: number,
    overrides: {
        spokenMs?: number;
        nbPatientTurns?: number;
        nbVoicedPatientTurns?: number;
        hasSufficientVoicedCoverage?: boolean;
        dspVersion?: string;
        modelVersion?: string;
        signalToNoiseDb?: number | null;
        deviceModel?: string;
        values?: ReadonlyMap<ProsodyMeasureKind, number>;
    } = {},
): EncounterProsodyMeasurement =>
    new EncounterProsodyMeasurement(
        new ProsodyAggregate(
            overrides.values ?? new Map([[ProsodyMeasureKind.ArticulationRate, marker]]),
            null,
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
            overrides.dspVersion ?? ProsodyStep.DSP_VERSION,
            overrides.modelVersion ?? '1.0.0',
            overrides.signalToNoiseDb === undefined ? 20 : overrides.signalToNoiseDb,
            overrides.deviceModel ?? 'Pixel 10a',
        ),
        new ProsodyTrackSet(new ProsodyTrack([], 0, 1), new ProsodyTrack([], 0, 1), new ProsodyTrack([], 0, 1)),
        null,
    );

const defaultQualitiesOf = (
    encounters: readonly Encounter[],
    readings: ReadonlyMap<string, EncounterProsodyMeasurement>,
): Map<string, EncounterAcousticQuality> => {
    const uuids = new Set([...encounters.map((encounter) => encounter.getUuid()), ...readings.keys()]);
    const qualities = new Map<string, EncounterAcousticQuality>();
    for (const uuid of uuids) {
        qualities.set(uuid, qualityOf(uuid));
    }

    return qualities;
};

const makeLoader = (
    encounters: readonly Encounter[],
    readings: ReadonlyMap<string, EncounterProsodyMeasurement>,
    qualities: ReadonlyMap<string, EncounterAcousticQuality> = defaultQualitiesOf(encounters, readings),
): {
    loader: VoiceHistoryLoader;
    findComparableHistory: jest.Mock;
    findByPatient: jest.Mock;
} => {
    const read = jest.fn(async (encounter: Encounter) => readings.get(encounter.getUuid()) as EncounterProsodyMeasurement);
    const byNewestFirst = [...encounters].sort(
        (first, second) => second.getCreatedAt().valueOf() - first.getCreatedAt().valueOf(),
    );
    const findComparableHistory = jest.fn(
        async (patientUuid: string, before: { valueOf(): number }, deviceModel: string, minSignalToNoiseDb: number) =>
            byNewestFirst.filter((encounter) => {
                const quality = qualities.get(encounter.getUuid());
                const signalToNoiseDb = quality?.getSignalToNoiseDb() ?? null;

                return (
                    encounter.getPatientId() === patientUuid &&
                    encounter.getCreatedAt().valueOf() < before.valueOf() &&
                    quality?.getDeviceModel() === deviceModel &&
                    signalToNoiseDb !== null &&
                    signalToNoiseDb >= minSignalToNoiseDb
                );
            }),
    );
    const findByPatient = jest.fn(async (patientUuid: string) =>
        byNewestFirst.filter((encounter) => encounter.getPatientId() === patientUuid),
    );
    const findMostRecentComparableDeviceModel = jest.fn(
        async (patientUuid: string, before: { valueOf(): number }, minSignalToNoiseDb: number) => {
            for (const encounter of byNewestFirst) {
                const quality = qualities.get(encounter.getUuid());
                const signalToNoiseDb = quality?.getSignalToNoiseDb() ?? null;
                if (
                    encounter.getPatientId() === patientUuid &&
                    encounter.getCreatedAt().valueOf() < before.valueOf() &&
                    signalToNoiseDb !== null &&
                    signalToNoiseDb >= minSignalToNoiseDb &&
                    quality?.getDeviceModel()
                ) {
                    return quality.getDeviceModel();
                }
            }

            return '';
        },
    );
    const encounterRepository = {
        findComparableHistory,
        findByPatient,
        findMostRecentComparableDeviceModel,
    } as unknown as EncounterRepository;
    const measurementLoader = { load: read } as unknown as EncounterProsodyMeasurementLoader;
    const comparability = new EncounterComparability();
    const habitHistoryLoader = new PatientHabitHistoryLoader(encounterRepository, measurementLoader, comparability);

    return {
        loader: new VoiceHistoryLoader(
            encounterRepository,
            measurementLoader,
            comparability,
            new MeasureHabitComparator(),
            habitHistoryLoader,
        ),
        findComparableHistory,
        findByPatient,
    };
};

describe('VoiceHistoryLoader', () => {
    it('orders the encounters oldest first, flags the current one and keeps every point of the reference', async () => {
        const current = encounterOf('current', 10);
        const before1 = encounterOf('before-1', 1);
        const before2 = encounterOf('before-2', 2);
        const later = encounterOf('later', 11);
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['before-1', readingOf(11)],
            ['before-2', readingOf(12)],
            ['later', readingOf(13)],
        ]);
        const { loader } = makeLoader([current, before1, before2, later], readings);

        const history = await loader.load(current, [ProsodyMeasureKind.ArticulationRate]);
        const series = history.getSeries(ProsodyMeasureKind.ArticulationRate);

        expect(series?.points.map((point) => point.encounterId)).toEqual(['before-1', 'before-2', 'current']);
        expect(series?.points.map((point) => point.value)).toEqual([11, 12, 0]);
        expect(series?.points.map((point) => point.isCurrentEncounter)).toEqual([false, false, true]);
        expect(history.referenceEncounterId).toBe('current');
    });

    it('matches the pipeline habit band exactly once the habit arms', async () => {
        const current = encounterOf('current', 10);
        const older = Array.from({ length: 5 }, (_, index) => encounterOf(`before-${index}`, index + 1));
        const readings = new Map<string, EncounterProsodyMeasurement>([['current', readingOf(0)]]);
        const values = [10, 11, 12, 13, 14];
        older.forEach((encounter, index) => readings.set(encounter.getUuid(), readingOf(values[index] as number)));
        const { loader } = makeLoader([current, ...older], readings);
        const previous = older.map((encounter) => readings.get(encounter.getUuid()) as EncounterProsodyMeasurement);
        const expected = new MeasureHabitComparator()
            .compare(ProsodyMeasureKind.ArticulationRate, 0, previous, new HabitStatus(5, 30, true))
            .habit;

        const history = await loader.load(current, [ProsodyMeasureKind.ArticulationRate]);
        const series = history.getSeries(ProsodyMeasureKind.ArticulationRate);

        expect(history.habitStatus.hasHabit()).toBe(true);
        expect(series?.habit?.low).toBe(expected?.low);
        expect(series?.habit?.high).toBe(expected?.high);
    });

    it('leaves the habit band null and keeps excluded encounters with their reason', async () => {
        const current = encounterOf('current', 10);
        const outdated = encounterOf('outdated', 1);
        const noisy = encounterOf('noisy', 2);
        const otherDevice = encounterOf('other-device', 3);
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0, { signalToNoiseDb: 11.9 })],
            ['outdated', readingOf(11, { modelVersion: '2.0.0' })],
            ['noisy', readingOf(12, { signalToNoiseDb: 11.9 })],
            ['other-device', readingOf(13, { deviceModel: 'iPad14,5' })],
        ]);
        const { loader } = makeLoader([current, outdated, noisy, otherDevice], readings);

        const history = await loader.load(current, [ProsodyMeasureKind.ArticulationRate]);
        const series = history.getSeries(ProsodyMeasureKind.ArticulationRate);

        expect(history.habitStatus.hasHabit()).toBe(false);
        expect(series?.habit).toBeNull();
        expect(series?.points.map((point) => point.isExcluded)).toEqual([true, true, true, true]);
        expect(series?.points.map((point) => point.exclusionReason)).toEqual([
            EncounterComparabilityIssue.OutdatedMeasures,
            EncounterComparabilityIssue.NoisyRoom,
            EncounterComparabilityIssue.OtherDevice,
            EncounterComparabilityIssue.NoisyRoom,
        ]);
    });

    it('returns a single excluded point for a reference without comparable history', async () => {
        const current = encounterOf('current', 10);
        const { loader } = makeLoader([current], new Map([['current', readingOf(0)]]));

        const history = await loader.load(current, [ProsodyMeasureKind.ArticulationRate]);
        const series = history.getSeries(ProsodyMeasureKind.ArticulationRate);

        expect(series?.points).toHaveLength(1);
        expect(series?.points[0]?.isCurrentEncounter).toBe(true);
        expect(history.habitStatus.nbComparableEncounters).toBe(0);
        expect(history.habitStatus.getNbMissing()).toBe(HabitStatus.REQUIRED_ENCOUNTERS);
    });

    it('counts one comparable previous encounter without arming the habit', async () => {
        const current = encounterOf('current', 10);
        const before = encounterOf('before', 1);
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['before', readingOf(11)],
        ]);
        const { loader } = makeLoader([current, before], readings);

        const history = await loader.load(current, [ProsodyMeasureKind.ArticulationRate]);
        const series = history.getSeries(ProsodyMeasureKind.ArticulationRate);

        expect(history.habitStatus.nbComparableEncounters).toBe(1);
        expect(history.habitStatus.hasHabit()).toBe(false);
        expect(series?.habit).toBeNull();
        expect(series?.points.map((point) => point.isExcluded)).toEqual([false, false]);
    });

    it('returns no points when the encounter has no patient', async () => {
        const current = encounterOf('current', 10, null);
        const { loader, findByPatient } = makeLoader([current], new Map([['current', readingOf(0)]]));

        const history = await loader.load(current, [ProsodyMeasureKind.ArticulationRate]);
        const series = history.getSeries(ProsodyMeasureKind.ArticulationRate);

        expect(series?.points).toEqual([]);
        expect(history.habitStatus.nbComparableEncounters).toBe(0);
        expect(findByPatient).not.toHaveBeenCalled();
    });
});
