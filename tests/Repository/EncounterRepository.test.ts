import { Encounter } from '@/Entity/Encounter';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { SpeechTurn } from '@/Entity';
import { EncounterStatus } from '@/Entity/EncounterStatus';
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

describe('EncounterRepository language', () => {
    test('recordTranscription prefills the encounter language with the therapist default', async () => {
        const { repository, therapistUuid, close } = await makeRepository();

        const encounter = await repository.recordTranscription(
            '/fixtures/lang.dat',
            makeSpeechTurns('v1'),
            therapistUuid,
            'parakeet-tdt-0.6b-v3-int8',
            '3.1',
        );

        expect(encounter.getLanguageTag()).toBe('fr');
        await close();
    });

    test('changeLanguage is free before any transcription', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid, { encryptedAudioPaths: ['/fixtures/d.dat'] });
        await repository.persist(encounter);

        expect(await repository.isRetranscriptionNeeded(encounter, 'en')).toBe(false);
        await repository.changeLanguage(encounter, 'en');

        expect(encounter.getLanguageTag()).toBe('en');
        await close();
    });

    test('isRetranscriptionNeeded is evaluated before changeLanguage on a transcribed encounter', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = await repository.recordTranscription(
            '/fixtures/e.dat',
            makeSpeechTurns('v1'),
            therapistUuid,
            'parakeet-tdt-0.6b-v3-int8',
            '3.1',
        );

        expect(await repository.isRetranscriptionNeeded(encounter, 'en')).toBe(true);
        await repository.changeLanguage(encounter, 'en');

        expect(encounter.getLanguageTag()).toBe('en');
        expect(await repository.isRetranscriptionNeeded(encounter, 'en')).toBe(false);
        await close();
    });

    test('changeLanguage to the same language never asks for a re-transcription', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = await repository.recordTranscription(
            '/fixtures/f.dat',
            makeSpeechTurns('v1'),
            therapistUuid,
            'parakeet-tdt-0.6b-v3-int8',
            '3.1',
        );

        expect(await repository.isRetranscriptionNeeded(encounter, 'fr')).toBe(false);
        await repository.changeLanguage(encounter, 'fr');

        expect(encounter.getLanguageTag()).toBe('fr');
        await close();
    });
});

describe('EncounterRepository transcription + lookups', () => {
    test('recordTranscription finds or creates the encounter and replaces the 1:1 transcription', async () => {
        const { repository, therapistUuid, close } = await makeRepository();

        const first = await repository.recordTranscription(
            '/fixtures/a.dat',
            makeSpeechTurns('v1'),
            therapistUuid,
            'parakeet-tdt-0.6b-v3-int8',
            '3.1',
        );
        const second = await repository.recordTranscription(
            '/fixtures/a.dat',
            makeSpeechTurns('v2'),
            therapistUuid,
            'parakeet-tdt-0.6b-v3-int8',
            '3.1',
        );

        expect(second.getUuid()).toBe(first.getUuid());
        const transcription = await repository.findTranscriptionOf(second);
        expect(transcription?.getSpeechTurns()[0].text).toBe('v2');
        expect(transcription?.getModelName()).toBe('parakeet-tdt-0.6b-v3-int8');
        expect(transcription?.getModelVersion()).toBe('3.1');
        expect(await repository.getEntityManager().count(Encounter)).toBe(1);
        expect(await repository.getEntityManager().count(Transcription)).toBe(1);
        await close();
    });

    test('recordTranscription marks a created encounter Completed with the duration derived from the turns', async () => {
        const { repository, therapistUuid, close } = await makeRepository();

        const encounter = await repository.recordTranscription(
            '/fixtures/b.dat',
            makeSpeechTurns('v1'),
            therapistUuid,
            'parakeet-tdt-0.6b-v3-int8',
            '3.1',
        );

        expect(encounter.getStatus()).toBe(EncounterStatus.Completed);
        expect(encounter.getTotalDuration()).toBe(1200);
        expect(encounter.getTherapistId()).toBe(therapistUuid);
        await close();
    });

    test('recordTranscription keeps the accumulated duration of an existing encounter', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        await repository.persist(
            makeEncounter(therapistUuid, { encryptedAudioPaths: ['/fixtures/c.dat'], totalDuration: 5000 }),
        );

        const encounter = await repository.recordTranscription(
            '/fixtures/c.dat',
            makeSpeechTurns('v1'),
            therapistUuid,
            'parakeet-tdt-0.6b-v3-int8',
            '3.1',
        );

        expect(encounter.getTotalDuration()).toBe(5000);
        expect(encounter.getStatus()).toBe(EncounterStatus.Completed);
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
