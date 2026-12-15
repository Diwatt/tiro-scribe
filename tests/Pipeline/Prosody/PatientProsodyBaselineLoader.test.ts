/**
 * PatientProsodyBaselineLoader tests: the baseline of an encounter takes the ten
 * most recent comparable encounters of the SAME patient strictly BEFORE it —
 * the current encounter and every later one are excluded, a reading with
 * another model version, too little speech or too few voiced turns is skipped,
 * and the result comes back oldest first.
 */

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import {
    EncounterProsodyReading,
    PatientProsodyBaselineLoader,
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
    marker: number,
    overrides: {
        spokenMs?: number;
        nbPatientTurns?: number;
        nbVoicedPatientTurns?: number;
        dspVersion?: string;
        modelVersion?: string;
    } = {},
): EncounterProsodyReading =>
    new EncounterProsodyReading(
        new Map([[ProsodyMeasureKind.Pace, marker]]),
        [],
        overrides.spokenMs ?? 300_000,
        overrides.nbPatientTurns ?? 20,
        overrides.nbVoicedPatientTurns ?? 20,
        0,
        null,
        true,
        overrides.dspVersion ?? 'prosody-dsp@1.0.0',
        overrides.modelVersion ?? '1.0.0',
        new ProsodyTrack([], 0, 1),
        new ProsodyTrack([], 0, 1),
        new ProsodyTrack([], 0, 1),
        600_000,
    );

const makeLoader = (
    encounters: readonly Encounter[],
    readings: ReadonlyMap<string, EncounterProsodyReading>,
): {
    loader: PatientProsodyBaselineLoader;
    read: jest.Mock;
    findByPatient: jest.Mock;
} => {
    const read = jest.fn(async (encounter: Encounter) => readings.get(encounter.getUuid()) as EncounterProsodyReading);
    const findByPatient = jest.fn(async (): Promise<Encounter[]> =>
        [...encounters].sort((first, second) => second.getCreatedAt().valueOf() - first.getCreatedAt().valueOf()),
    );

    return {
        loader: new PatientProsodyBaselineLoader(
            { findByPatient } as unknown as EncounterRepository,
            { read } as unknown as EncounterProsodyReadingLoader,
        ),
        read,
        findByPatient,
    };
};

describe('PatientProsodyBaselineLoader', () => {
    it('returns no baseline when the encounter has no patient', async () => {
        const current = encounterOf('current', 10, null);
        const { loader, findByPatient } = makeLoader([current], new Map());

        const readings = await loader.loadBefore(current, readingOf(0));

        expect(readings).toEqual([]);
        expect(findByPatient).not.toHaveBeenCalled();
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
        const readings = new Map<string, EncounterProsodyReading>([
            ['current', readingOf(0)],
            ['later', readingOf(1)],
            ['before-1', readingOf(11)],
            ['before-2', readingOf(12)],
            ['other-model', readingOf(13, { modelVersion: '2.0.0' })],
            ['other-dsp', readingOf(14, { dspVersion: 'prosody-dsp@0.9.0' })],
            ['few-turns', readingOf(15, { spokenMs: 10_000, nbPatientTurns: 3, nbVoicedPatientTurns: 3 })],
            ['low-voiced', readingOf(16, { nbPatientTurns: 20, nbVoicedPatientTurns: 5 })],
            ['no-turns', readingOf(17, { nbPatientTurns: 0, nbVoicedPatientTurns: 0 })],
        ]);
        const { loader } = makeLoader(encounters, readings);

        const loaded = await loader.loadBefore(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValueOf(ProsodyMeasureKind.Pace))).toEqual([11, 12]);
    });

    it('accepts a short encounter with enough spoken minutes', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current, encounterOf('long-speech', 1)];
        const readings = new Map<string, EncounterProsodyReading>([
            ['current', readingOf(0)],
            ['long-speech', readingOf(21, { spokenMs: 180_000, nbPatientTurns: 4, nbVoicedPatientTurns: 2 })],
        ]);
        const { loader } = makeLoader(encounters, readings);

        const loaded = await loader.loadBefore(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValueOf(ProsodyMeasureKind.Pace))).toEqual([21]);
    });

    it('keeps a partial window growing between five and ten comparable encounters', async () => {
        const current = encounterOf('current', 20);
        const older = Array.from({ length: 7 }, (_, index) => encounterOf(`before-${index}`, 19 - index));
        const readings = new Map<string, EncounterProsodyReading>([['current', readingOf(0)]]);
        older.forEach((encounter, index) => readings.set(encounter.getUuid(), readingOf(100 - index)));
        const { loader, read } = makeLoader([current, ...older], readings);

        const loaded = await loader.loadBefore(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValueOf(ProsodyMeasureKind.Pace))).toEqual([94, 95, 96, 97, 98, 99, 100]);
        expect(read).toHaveBeenCalledTimes(7);
    });

    it('keeps the ten most recent comparable encounters and stops reading once full', async () => {
        const current = encounterOf('current', 20);
        const older = Array.from({ length: 12 }, (_, index) => encounterOf(`before-${index}`, 19 - index));
        const readings = new Map<string, EncounterProsodyReading>([['current', readingOf(0)]]);
        older.forEach((encounter, index) => readings.set(encounter.getUuid(), readingOf(100 - index)));
        const { loader, read } = makeLoader([current, ...older], readings);

        const loaded = await loader.loadBefore(current, readingOf(0));

        expect(loaded.map((reading) => reading.getValueOf(ProsodyMeasureKind.Pace))).toEqual([
            91, 92, 93, 94, 95, 96, 97, 98, 99, 100,
        ]);
        expect(read).toHaveBeenCalledTimes(10);
    });

    it('returns no baseline when no candidate is comparable', async () => {
        const current = encounterOf('current', 10);
        const encounters = [current, encounterOf('other-model', 1)];
        const readings = new Map<string, EncounterProsodyReading>([
            ['current', readingOf(0)],
            ['other-model', readingOf(31, { modelVersion: '2.0.0' })],
        ]);
        const { loader } = makeLoader(encounters, readings);

        expect(await loader.loadBefore(current, readingOf(0))).toEqual([]);
    });
});
