/**
 * TurnProsodyMetricsRepository tests: one row per attributed turn, keyed by
 * (encounter, turnId). A replay updates the turn row in place instead of stacking a
 * second one, the encounter reads come back in reading order, and a deleted
 * encounter takes its rows with it.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { Therapist } from '@/Entity/Therapist';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import type { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';
import { createTestOrm } from '../helpers/mikroOrm';

const rowOf = (
    encounterId: string,
    turnId: string,
    overrides: Partial<TurnProsodyMetrics> = {},
): TurnProsodyMetrics =>
    new TurnProsodyMetrics({
        encounterId,
        turnId,
        segmentIndex: 0,
        speakerLabel: 'patient',
        startTime: 1_000,
        endTime: 3_000,
        nbFrames: 31,
        voicedRatio: 0.8,
        medianPitchHz: 180,
        pitchDispersionSemitones: 2.4,
        averageIntensityDbfs: -24.5,
        intensityDispersionDb: 3.1,
        speakingRateWordsPerMinute: 132,
        modelName: 'crepe-tiny',
        modelVersion: '1.0.0',
        dspVersion: 'prosody-dsp@1.0.0',
        ...overrides,
    });

describe('TurnProsodyMetricsRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounterId: string;
    let repository: TurnProsodyMetricsRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const therapist = new Therapist({});
        await orm.em.persist(therapist);
        const encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await orm.em.persist(encounter);
        await orm.em.flush();
        encounterId = encounter.getUuid();
        repository = orm.em.getRepository(TurnProsodyMetrics) as unknown as TurnProsodyMetricsRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('persists the measures and the model identity of one turn', async () => {
        await repository.saveTurn(rowOf(encounterId, 'turn-1'));

        const stored = await repository.findForTurn(encounterId, 'turn-1');
        expect(stored?.getTurnId()).toBe('turn-1');
        expect(stored?.getSpeakerLabel()).toBe('patient');
        expect(stored?.getStartTime()).toBe(1_000);
        expect(stored?.getEndTime()).toBe(3_000);
        expect(stored?.getNbFrames()).toBe(31);
        expect(stored?.getVoicedRatio()).toBeCloseTo(0.8, 6);
        expect(stored?.getMedianPitchHz()).toBeCloseTo(180, 6);
        expect(stored?.getPitchDispersionSemitones()).toBeCloseTo(2.4, 6);
        expect(stored?.getAverageIntensityDbfs()).toBeCloseTo(-24.5, 6);
        expect(stored?.getIntensityDispersionDb()).toBeCloseTo(3.1, 6);
        expect(stored?.getSpeakingRateWordsPerMinute()).toBeCloseTo(132, 6);
        expect(stored?.getModelName()).toBe('crepe-tiny');
        expect(stored?.getModelVersion()).toBe('1.0.0');
        expect(stored?.getDspVersion()).toBe('prosody-dsp@1.0.0');
    });

    it('updates the turn row in place on a replay instead of stacking a second one', async () => {
        await repository.saveTurn(rowOf(encounterId, 'turn-1'));
        const first = await repository.findForTurn(encounterId, 'turn-1');
        await repository.saveTurn(rowOf(encounterId, 'turn-1', { speakerLabel: 'therapist', medianPitchHz: 210 }));

        expect(await repository.countForEncounter(encounterId)).toBe(1);
        const stored = await repository.findForTurn(encounterId, 'turn-1');
        expect(stored?.getUuid()).toBe(first?.getUuid());
        expect(stored?.getSpeakerLabel()).toBe('therapist');
        expect(stored?.getMedianPitchHz()).toBeCloseTo(210, 6);
    });

    it('returns the rows of an encounter in reading order', async () => {
        await repository.saveTurn(rowOf(encounterId, 'turn-late', { startTime: 9_000, endTime: 11_000 }));
        await repository.saveTurn(rowOf(encounterId, 'turn-early', { startTime: 1_000, endTime: 2_000 }));

        const rows = await repository.findByEncounter(encounterId);

        expect(rows.map((row) => row.getTurnId())).toEqual(['turn-early', 'turn-late']);
    });

    it('finds no row for a turn never measured', async () => {
        expect(await repository.findForTurn(encounterId, 'unknown')).toBeNull();
    });

    it('deletes every row of the encounter', async () => {
        await repository.saveTurn(rowOf(encounterId, 'turn-1'));
        await repository.saveTurn(rowOf(encounterId, 'turn-2'));

        await repository.deleteByEncounter(encounterId);

        expect(await repository.countForEncounter(encounterId)).toBe(0);
    });

    it('takes the rows with a deleted encounter', async () => {
        await repository.saveTurn(rowOf(encounterId, 'turn-1'));

        await orm.em.nativeDelete(Encounter, { uuid: encounterId });

        expect(await repository.countForEncounter(encounterId)).toBe(0);
    });
});
