/**
 * PatientHabitHistoryLoader tests: the history of an encounter takes the ten
 * most recent comparable encounters of the SAME patient strictly BEFORE it —
 * the current encounter and every later one are excluded, a reading with
 * another model version, too little speech, too few voiced turns or a different
 * device model is skipped, and the result comes back oldest first. The
 * repository mock simulates the SQL filters (patient, date, device, SNR floor).
 */

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import {
    EncounterComparability,
    EncounterProsodyMeasurement,
    EncounterTimeline,
    MeasureProvenance,
    PatientHabitHistoryLoader,
    ProsodyAggregate,
    ProsodyMeasureKind,
    ProsodyStep,
    ProsodyTrack,
    ProsodyTrackSet,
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
    } = {},
): EncounterProsodyMeasurement =>
    new EncounterProsodyMeasurement(
        new ProsodyAggregate(new Map([[ProsodyMeasureKind.ArticulationRate, marker]]), null),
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
    loader: PatientHabitHistoryLoader;
    read: jest.Mock;
    findComparableHistory: jest.Mock;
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

    return {
        loader: new PatientHabitHistoryLoader(
            { findComparableHistory, findMostRecentComparableDeviceModel } as unknown as EncounterRepository,
            { load: read } as unknown as EncounterProsodyMeasurementLoader,
            new EncounterComparability(),
        ),
        read,
        findComparableHistory,
    };
};

describe('PatientHabitHistoryLoader', () => {
    it('returns no history when the encounter has no patient', async () => {
        const current = encounterOf('current', 10, null);
        const { loader, findComparableHistory } = makeLoader([current], new Map());

        const readings = await loader.load(current, readingOf(0));

        expect(readings).toEqual([]);
        expect(findComparableHistory).not.toHaveBeenCalled();
    });

    it('keeps only the comparable encounters strictly before the current one, oldest first', async () => {
        const current = encounterOf('current', 10);
        const encounters = [
            current,
            encounterOf('later', 11),
            encounterOf('before-1', 1),
            encounterOf('before-2', 2),
            encounterOf('other-model', 3),
            encounterOf('other-dsp', 4),
            encounterOf('few-turns', 5),
            encounterOf('low-voiced', 6),
            encounterOf('no-turns', 7),
        ];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['later', readingOf(1)],
            ['before-1', readingOf(11)],
            ['before-2', readingOf(12)],
            ['other-model', readingOf(13, { modelVersion: '2.0.0' })],
            ['other-dsp', readingOf(14, { dspVersion: 'prosody-dsp@2.1.0' })],
            ['few-turns', readingOf(15, { spokenMs: 10_000, nbPatientTurns: 3, nbVoicedPatientTurns: 3 })],
            ['low-voiced', readingOf(16, { hasSufficientVoicedCoverage: false })],
            ['no-turns', readingOf(17, { spokenMs: 0, nbPatientTurns: 0, nbVoicedPatientTurns: 0, hasSufficientVoicedCoverage: false })],
        ]);
        const { loader } = makeLoader(encounters, readings);

        const loaded = await loader.load(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValue(ProsodyMeasureKind.ArticulationRate))).toEqual([11, 12]);
    });

    it('rejects a short encounter even with many turns', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current, encounterOf('two-minutes', 1)];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['two-minutes', readingOf(21, { spokenMs: 120_000, nbPatientTurns: 50, nbVoicedPatientTurns: 50 })],
        ]);
        const { loader } = makeLoader(encounters, readings);

        expect(await loader.load(current, readingOf(0))).toEqual([]);
    });

    it('accepts an encounter at the spoken floor with sufficient voiced coverage', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current, encounterOf('long-speech', 1)];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['long-speech', readingOf(21, { spokenMs: 180_000, nbPatientTurns: 4, nbVoicedPatientTurns: 2 })],
        ]);
        const { loader } = makeLoader(encounters, readings);

        const loaded = await loader.load(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValue(ProsodyMeasureKind.ArticulationRate))).toEqual([21]);
    });

    it('keeps a partial window growing between five and ten comparable encounters', async () => {
        const current = encounterOf('current', 20);
        const older = Array.from({ length: 7 }, (_, index) => encounterOf(`before-${index}`, 19 - index));
        const readings = new Map<string, EncounterProsodyMeasurement>([['current', readingOf(0)]]);
        older.forEach((encounter, index) => readings.set(encounter.getUuid(), readingOf(100 - index)));
        const { loader, read } = makeLoader([current, ...older], readings);

        const loaded = await loader.load(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValue(ProsodyMeasureKind.ArticulationRate))).toEqual([94, 95, 96, 97, 98, 99, 100]);
        expect(read).toHaveBeenCalledTimes(7);
    });

    it('keeps the ten most recent comparable encounters and stops reading once full', async () => {
        const current = encounterOf('current', 20);
        const older = Array.from({ length: 12 }, (_, index) => encounterOf(`before-${index}`, 19 - index));
        const readings = new Map<string, EncounterProsodyMeasurement>([['current', readingOf(0)]]);
        older.forEach((encounter, index) => readings.set(encounter.getUuid(), readingOf(100 - index)));
        const { loader, read } = makeLoader([current, ...older], readings);

        const loaded = await loader.load(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValue(ProsodyMeasureKind.ArticulationRate))).toEqual([
            91, 92, 93, 94, 95, 96, 97, 98, 99, 100,
        ]);
        expect(read).toHaveBeenCalledTimes(10);
    });

    it('returns no history when no candidate is comparable', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current, encounterOf('other-model', 1)];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['other-model', readingOf(31, { modelVersion: '2.0.0' })],
        ]);
        const { loader } = makeLoader(encounters, readings);

        expect(await loader.load(current, readingOf(0))).toEqual([]);
    });

    it('rejects a candidate without sufficient voiced coverage', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current, encounterOf('unvoiced', 1)];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['unvoiced', readingOf(31, { hasSufficientVoicedCoverage: false })],
        ]);
        const { loader } = makeLoader(encounters, readings);

        expect(await loader.load(current, readingOf(0))).toEqual([]);
    });

    it('returns no history when the current encounter has no comparable acoustic quality', async () => {
        const current = encounterOf('current', 10);
        const before = encounterOf('before', 1);
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['before', readingOf(11)],
        ]);
        const { loader } = makeLoader([current, before], readings);

        expect(await loader.load(current, readingOf(0, { signalToNoiseDb: 11.9 }))).toEqual([]);
        expect(await loader.load(current, readingOf(0, { signalToNoiseDb: null }))).toEqual([]);
        expect(
            (await loader.load(current, readingOf(0, { signalToNoiseDb: 12 }))).map((reading) =>
                reading.getValue(ProsodyMeasureKind.ArticulationRate),
            ),
        ).toEqual([11]);
        expect(await loader.load(current, readingOf(0, { deviceModel: '' }))).toEqual([]);
        expect(await loader.load(current, readingOf(0, { hasSufficientVoicedCoverage: false }))).toEqual([]);
        expect(await loader.load(current, readingOf(0, { spokenMs: 179_999 }))).toEqual([]);
        expect(await loader.load(current, readingOf(0, { dspVersion: 'prosody-dsp@2.1.0' }))).toEqual([]);
    });

    it('skips a candidate without quality, below the signal-to-noise floor or on another device', async () => {
        const current = encounterOf('current', 10);
        const keep = encounterOf('keep', 1);
        const legacy = encounterOf('legacy', 2);
        const noisy = encounterOf('noisy', 3);
        const otherDevice = encounterOf('other-device', 4);
        const encounters = [current, keep, legacy, noisy, otherDevice];
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['keep', readingOf(11)],
            ['legacy', readingOf(12)],
            ['noisy', readingOf(13)],
            ['other-device', readingOf(14)],
        ]);
        const qualities = defaultQualitiesOf(encounters, readings);
        qualities.delete('legacy');
        qualities.set('noisy', qualityOf('noisy', 11.9));
        qualities.set('other-device', qualityOf('other-device', 20, 'iPad14,5'));
        const { loader, read } = makeLoader(encounters, readings, qualities);

        const loaded = await loader.load(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValue(ProsodyMeasureKind.ArticulationRate))).toEqual([11]);
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('accepts a candidate at the signal-to-noise floor on the same device', async () => {
        const current = encounterOf('current', 10);
        const before = encounterOf('before', 1);
        const readings = new Map<string, EncounterProsodyMeasurement>([
            ['current', readingOf(0)],
            ['before', readingOf(11)],
        ]);
        const qualities = defaultQualitiesOf([current, before], readings);
        qualities.set('before', qualityOf('before', 12, 'Pixel 10a'));
        const { loader } = makeLoader([current, before], readings, qualities);

        const loaded = await loader.load(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValue(ProsodyMeasureKind.ArticulationRate))).toEqual([11]);
    });

    describe('loadHabitDeviceModel', () => {
        it('returns the device of the most recent comparable encounter before the current one', async () => {
            const current = encounterOf('current', 10);
            const noisy = encounterOf('noisy', 9);
            const before = encounterOf('before', 1);
            const qualities = defaultQualitiesOf([current, noisy, before], new Map());
            qualities.set('noisy', qualityOf('noisy', 5, 'iPad14,5'));
            const { loader } = makeLoader([current, noisy, before], new Map(), qualities);

            expect(await loader.loadHabitDeviceModel(current)).toBe('Pixel 10a');
        });

        it('returns an empty model without a patient or comparable history', async () => {
            const noPatient = encounterOf('current', 10, null);
            const { loader } = makeLoader([noPatient], new Map());

            expect(await loader.loadHabitDeviceModel(noPatient)).toBe('');
            expect(await loader.loadHabitDeviceModel(encounterOf('lonely', 10))).toBe('');
        });
    });
});
