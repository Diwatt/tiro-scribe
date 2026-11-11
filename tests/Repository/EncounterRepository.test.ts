import { Encounter } from '@/Entity/Encounter';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { SpeechTurn } from '@/Entity';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { createTestOrm } from '../helpers/mikroOrm';
import { EncounterRepository } from '../../src/Repository/EncounterRepository';

dayjs.extend(utc);

const makeSpeechTurns = (text: string): SpeechTurn[] => [new SpeechTurn('turn-1', 0, 1200, text, 'unassigned', 1)];

const makeRepository = async (): Promise<{
    repository: EncounterRepository;
    therapistUuid: string;
    close: () => Promise<void>;
}> => {
    const orm = await createTestOrm([Therapist, Encounter, Transcription]);
    const therapist = new Therapist();
    await orm.em.upsert(therapist);

    return {
        repository: new EncounterRepository(orm.em, Encounter),
        therapistUuid: therapist.uuid,
        close: () => orm.close(true),
    };
};

const makeEncounter = (therapistUuid: string, data: Partial<Encounter> = {}): Encounter =>
    new Encounter({ therapistId: therapistUuid, ...data });

describe('EncounterRepository transcription + lookups', () => {
    test('recordTranscription creates then replaces the 1:1 transcription', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid, { encryptedAudioPaths: ['/fixtures/a.dat'] });
        await repository.persist(encounter);

        await repository.recordTranscription(encounter, makeSpeechTurns('v1'), 'parakeet-tdt-0.6b-v3-int8', '3.1');
        await repository.recordTranscription(encounter, makeSpeechTurns('v2'), 'parakeet-tdt-0.6b-v3-int8', '3.1');

        const transcription = await repository.findTranscriptionOf(encounter);
        expect(transcription?.getSpeechTurns()[0].text).toBe('v2');
        expect(transcription?.getModelName()).toBe('parakeet-tdt-0.6b-v3-int8');
        expect(transcription?.getModelVersion()).toBe('3.1');
        expect(await repository.getEntityManager().count(Transcription)).toBe(1);
        await close();
    });

    test('findTranscriptionOf returns null when never transcribed', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid);
        await repository.persist(encounter);

        expect(await repository.findTranscriptionOf(encounter)).toBeNull();
        await close();
    });

    test('findByEncryptedAudioPath matches the stored path and misses unknown paths', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        await repository.persist(makeEncounter(therapistUuid, { uuid: 'enc-1', encryptedAudioPaths: ['/fixtures/a.dat'] }));

        const found = await repository.findByEncryptedAudioPath('/fixtures/a.dat');
        expect(found?.getUuid()).toBe('enc-1');
        expect(await repository.findByEncryptedAudioPath('/fixtures/unknown.dat')).toBeNull();
        await close();
    });

    test('findLatest returns the most recently created encounter', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        await repository.persist(
            makeEncounter(therapistUuid, { uuid: 'enc-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z') }),
        );
        await repository.persist(
            makeEncounter(therapistUuid, { uuid: 'enc-new', createdAt: dayjs.utc('2026-03-01T10:00:00Z') }),
        );

        const latest = await repository.findLatest();
        expect(latest?.getUuid()).toBe('enc-new');
        await close();
    });
});
