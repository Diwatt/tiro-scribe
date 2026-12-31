import { File } from 'expo-file-system';
// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import type { AppLogger } from '@/Core/AppLogger';
import { E2eEncounterPurger } from '@/DevConsole/E2e/E2eEncounterPurger';
import { ScenarioRunDirectory } from '@/DevConsole/E2e/ScenarioRunDirectory';
import { Encounter } from '@/Entity/Encounter';
import { Therapist } from '@/Entity/Therapist';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { createTestOrm } from '../../helpers/mikroOrm';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeBench = async (): Promise<{
    purge: E2eEncounterPurger;
    repository: EncounterRepository;
    therapistUuid: string;
    close: () => Promise<void>;
}> => {
    const orm = await createTestOrm([Therapist, Encounter]);
    const therapist = new Therapist();
    await orm.em.upsert(therapist);
    const repository = new EncounterRepository(orm.em, Encounter);

    return {
        purge: new E2eEncounterPurger(repository, ScenarioRunDirectory.RUNS_ROOT_PATH, makeLogger()),
        repository,
        therapistUuid: therapist.uuid,
        close: () => orm.close(true),
    };
};

const makeEncounter = (therapistUuid: string, tag: string): Encounter =>
    new Encounter({
        therapistId: therapistUuid,
        encryptedAudioPaths: [`/data/user/0/files/encounter-${tag}.dat`],
    });

const writeRunManifest = async (runId: string, encounterUuids: string[]): Promise<void> => {
    const manifest = new File(
        `file://${ScenarioRunDirectory.RUNS_ROOT_PATH}/${runId}`,
        ScenarioRunDirectory.ENCOUNTERS_MANIFEST_FILE_NAME,
    );
    manifest.parentDirectory.create({ intermediates: true, idempotent: true });
    await manifest.write(JSON.stringify(encounterUuids, null, 2));
};

describe('E2eEncounterPurger', () => {
    test('purgeLeftovers deletes only the encounters the run manifests list', async () => {
        const { purge, repository, therapistUuid, close } = await makeBench();
        const listed = makeEncounter(therapistUuid, 'listed');
        const unlisted = makeEncounter(therapistUuid, 'unlisted');
        await repository.persist(listed);
        await repository.persist(unlisted);
        await writeRunManifest('run-1', [listed.getUuid()]);

        const nbPurged = await purge.purgeLeftovers();

        expect(nbPurged).toBe(1);
        expect(await repository.exists(listed.getUuid())).toBe(false);
        expect(await repository.exists(unlisted.getUuid())).toBe(true);
        await close();
    });

    test('purgeLeftovers deletes the manifest it processed so a second pass finds nothing', async () => {
        const { purge, repository, therapistUuid, close } = await makeBench();
        const encounter = makeEncounter(therapistUuid, 'leftover');
        await repository.persist(encounter);
        await writeRunManifest('run-1', [encounter.getUuid()]);

        expect(await purge.purgeLeftovers()).toBe(1);
        const manifest = new File(
            `file://${ScenarioRunDirectory.RUNS_ROOT_PATH}/run-1`,
            ScenarioRunDirectory.ENCOUNTERS_MANIFEST_FILE_NAME,
        );
        expect(manifest.exists).toBe(false);
        expect(await purge.purgeLeftovers()).toBe(0);
        await close();
    });

    test('purgeLeftovers returns zero and touches nothing without any manifest', async () => {
        const { purge, repository, therapistUuid, close } = await makeBench();
        const encounter = makeEncounter(therapistUuid, 'kept');
        await repository.persist(encounter);

        expect(await purge.purgeLeftovers()).toBe(0);
        expect(await repository.exists(encounter.getUuid())).toBe(true);
        await close();
    });

    test('purgeEncounter deletes the encounter the run created', async () => {
        const { purge, repository, therapistUuid, close } = await makeBench();
        const encounter = makeEncounter(therapistUuid, 'created');
        await repository.persist(encounter);

        await purge.purgeEncounter(encounter);

        expect(await repository.exists(encounter.getUuid())).toBe(false);
        await close();
    });
});
