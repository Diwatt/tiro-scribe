import { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import { ENTITY_CLASSES } from '@/Entity';
import { Patient } from '@/Entity/Patient';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { SpeakerAttribution, SpeechTurn } from '@/Entity';
import { RecoveryStatus } from '@/Entity/Value/RecoveryStatus';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { StepKey } from '@/Entity/Value/StepKey';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { createTestOrm } from '../helpers/mikroOrm';
import { EncounterRepository } from '../../src/Repository/EncounterRepository';
import { EncounterNotFoundException } from '@/Exception/EncounterNotFoundException';
import { PatientNotFoundException } from '@/Exception/PatientNotFoundException';
import { PipelineException } from '@/Exception/PipelineException';
import { SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition/SpeakerModelContract';
import { Biocode } from '@/InferenceModel/SpeakerRecognition/Biocode';
import type { AppLogger } from '@/Core/AppLogger';
import { PatientRepository } from '../../src/Repository/PatientRepository';
import { PatientMatcher } from '@/Pipeline/Diarize/PatientMatcher';

dayjs.extend(utc);

const makeSpeechTurns = (text: string): SpeechTurn[] => [new SpeechTurn('turn-1', 0, 1200, text, 1, new SpeakerAttribution('unassigned'))];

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

/** A transcribed encounter persisted by hand: the old transcription path the
 * pipeline replaced is gone, the rows are the setup. */
const persistTranscribedEncounter = async (
    repository: EncounterRepository,
    therapistUuid: string,
    path: string,
): Promise<Encounter> => {
    const encounter = makeEncounter(therapistUuid, { encryptedAudioPaths: [path] });
    await repository.persist(encounter);
    const em = repository.getEntityManager();
    em.persist(
        new Transcription({
            encounterId: encounter.getUuid(),
            modelName: 'asr-whisper-large-v3-turbo-int8',
            modelVersion: '3.1',
            speechTurns: makeSpeechTurns('v1'),
        }),
    );
    await em.flush();

    return encounter;
};

const makeEncounter = (therapistUuid: string, data: Partial<Encounter> = {}): Encounter =>
    new Encounter({ therapistId: therapistUuid, ...data });

describe('EncounterRepository language', () => {
    test('findOrCreateForRecording prefills the encounter language with the therapist default', async () => {
        const { repository, therapistUuid, close } = await makeRepository();

        const encounter = await repository.findOrCreateForRecording('/fixtures/lang.dat', therapistUuid);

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
        const encounter = await persistTranscribedEncounter(repository, therapistUuid, '/fixtures/e.dat');

        expect(await repository.isRetranscriptionNeeded(encounter, 'en')).toBe(true);
        await repository.changeLanguage(encounter, 'en');

        expect(encounter.getLanguageTag()).toBe('en');
        expect(await repository.isRetranscriptionNeeded(encounter, 'en')).toBe(false);
        await close();
    });

    test('changeLanguage to the same language never asks for a re-transcription', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = await persistTranscribedEncounter(repository, therapistUuid, '/fixtures/f.dat');

        expect(await repository.isRetranscriptionNeeded(encounter, 'fr')).toBe(false);
        await repository.changeLanguage(encounter, 'fr');

        expect(encounter.getLanguageTag()).toBe('fr');
        await close();
    });
});

describe('EncounterRepository transcription + lookups', () => {
    test('findTranscription returns null when never transcribed', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid);
        await repository.persist(encounter);

        expect(await repository.findTranscription(encounter)).toBeNull();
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

describe('EncounterRepository replaceSegmentTurns', () => {
    test('stamps the model identity and the bundle checksum on a fresh transcription row', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid);
        await repository.persist(encounter);

        await repository.replaceSegmentTurns(
            encounter,
            'asr-whisper-large-v3-turbo-int8',
            '3.1',
            'checksum-1',
            0,
            makeSpeechTurns('v1'),
        );

        const row = await repository.findTranscription(encounter);
        expect(row?.getModelName()).toBe('asr-whisper-large-v3-turbo-int8');
        expect(row?.getModelVersion()).toBe('3.1');
        expect(row?.getModelFileChecksum()).toBe('checksum-1');
        await close();
    });

    test('replaces the stored checksum when a later segment carries a new bundle', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid);
        await repository.persist(encounter);

        await repository.replaceSegmentTurns(
            encounter,
            'asr-whisper-large-v3-turbo-int8',
            '3.1',
            'checksum-1',
            0,
            makeSpeechTurns('v1'),
        );
        await repository.replaceSegmentTurns(
            encounter,
            'asr-whisper-large-v3-turbo-int8',
            '3.1',
            'checksum-2',
            1,
            makeSpeechTurns('v2'),
        );

        const row = await repository.findTranscription(encounter);
        expect(row?.getModelFileChecksum()).toBe('checksum-2');
        await close();
    });
});

describe('EncounterRepository markRecovered', () => {
    test('marks the recovered encounter ToProcess with the real duration and the interruption signal', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid, { encryptedAudioPaths: ['/audio/crash.dat'] });
        await repository.persist(encounter);

        await repository.markRecovered(encounter, 64_680, RecoveryStatus.Interrupted);

        const reloaded = await repository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getStatus()).toBe(EncounterStatus.ToProcess);
        expect(reloaded?.getTotalDuration()).toBe(64_680);
        expect(reloaded?.getRecoveryStatus()).toBe(RecoveryStatus.Interrupted);
        await close();
    });

    test('a clean stream recovery leaves the signal null', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid, { encryptedAudioPaths: ['/audio/clean.dat'] });
        await repository.persist(encounter);

        await repository.markRecovered(encounter, 1_500, null);

        const reloaded = await repository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getStatus()).toBe(EncounterStatus.ToProcess);
        expect(reloaded?.getRecoveryStatus()).toBeNull();
        await close();
    });
});

describe('EncounterRepository scoped status writes', () => {
    test('updateStatus never clobbers the live vad cursor another producer wrote', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid, { encryptedAudioPaths: ['/audio/live.dat'] });
        await repository.persist(encounter);
        // the live pass persists its cursor while the recorder still holds its
        // creation-time instance
        await repository.updateLiveVadCoveredMsById(encounter.getUuid(), 139_920);

        await repository.updateStatus(encounter, EncounterStatus.ToProcess, 139_920);

        const reloaded = await repository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getStatus()).toBe(EncounterStatus.ToProcess);
        expect(reloaded?.getTotalDuration()).toBe(139_920);
        expect(reloaded?.getLiveVadCoveredMs()).toBe(139_920);
        await close();
    });

    test('markRecovered never clobbers the live vad cursor a crashed capture wrote', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        const encounter = makeEncounter(therapistUuid, { encryptedAudioPaths: ['/audio/crash-live.dat'] });
        await repository.persist(encounter);
        await repository.updateLiveVadCoveredMsById(encounter.getUuid(), 64_680);

        await repository.markRecovered(encounter, 64_680, RecoveryStatus.Interrupted);

        const reloaded = await repository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getStatus()).toBe(EncounterStatus.ToProcess);
        expect(reloaded?.getTotalDuration()).toBe(64_680);
        expect(reloaded?.getRecoveryStatus()).toBe(RecoveryStatus.Interrupted);
        expect(reloaded?.getLiveVadCoveredMs()).toBe(64_680);
        await close();
    });
});

describe('EncounterRepository findAllNewestFirst', () => {
    test('returns every encounter newest first without a limit', async () => {
        const { repository, therapistUuid, close } = await makeRepository();
        await repository.persist(makeEncounter(therapistUuid, { uuid: 'enc-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z') }));
        await repository.persist(makeEncounter(therapistUuid, { uuid: 'enc-mid', createdAt: dayjs.utc('2026-02-01T10:00:00Z') }));
        await repository.persist(makeEncounter(therapistUuid, { uuid: 'enc-new', createdAt: dayjs.utc('2026-03-01T10:00:00Z') }));

        const encounters = await repository.findAllNewestFirst();

        expect(encounters.map((encounter) => encounter.getUuid())).toEqual(['enc-new', 'enc-mid', 'enc-old']);
        await close();
    });
});

describe('EncounterRepository patient lookups', () => {
    const makeRepositoryWithPatients = async () => {
        const orm = await createTestOrm([Therapist, Patient, Encounter, Transcription]);
        const therapist = new Therapist();
        await orm.em.upsert(therapist);
        await orm.em.upsert(new Patient({ uuid: 'patient-a' }));
        await orm.em.upsert(new Patient({ uuid: 'patient-b' }));
        const repository = new EncounterRepository(orm.em, Encounter);
        await repository.persist(
            makeEncounter(therapist.uuid, { uuid: 'enc-a-old', patientId: 'patient-a', createdAt: dayjs.utc('2026-01-01T10:00:00Z') }),
        );
        await repository.persist(
            makeEncounter(therapist.uuid, { uuid: 'enc-a-new', patientId: 'patient-a', createdAt: dayjs.utc('2026-03-01T10:00:00Z') }),
        );
        await repository.persist(
            makeEncounter(therapist.uuid, { uuid: 'enc-b', patientId: 'patient-b', createdAt: dayjs.utc('2026-02-01T10:00:00Z') }),
        );
        await repository.persist(
            makeEncounter(therapist.uuid, { uuid: 'enc-none', createdAt: dayjs.utc('2026-04-01T10:00:00Z') }),
        );

        return { repository, close: () => orm.close(true) };
    };

    test('findAttachedToPatient skips the unattached encounters, newest first', async () => {
        const { repository, close } = await makeRepositoryWithPatients();

        const encounters = await repository.findAttachedToPatient();

        expect(encounters.map((encounter) => encounter.getUuid())).toEqual(['enc-a-new', 'enc-b', 'enc-a-old']);
        await close();
    });

    test('findByPatient returns only that patient, newest first', async () => {
        const { repository, close } = await makeRepositoryWithPatients();

        const encounters = await repository.findByPatient('patient-a');

        expect(encounters.map((encounter) => encounter.getUuid())).toEqual(['enc-a-new', 'enc-a-old']);
        await close();
    });
});

describe('EncounterRepository reassignAllTo', () => {
    const makeRepositoryWithStale = async () => {
        const context = await makeRepository();
        const stale = new Therapist();
        stale.setUuid('therapist-stale');
        await context.repository.getEntityManager().upsert(stale);

        return context;
    };

    test('moves every encounter of the stale therapists under the new one', async () => {
        const { repository, therapistUuid, close } = await makeRepositoryWithStale();
        await repository.persist(makeEncounter('therapist-stale', { uuid: 'enc-a', encryptedAudioPaths: ['/fixtures/a.dat'] }));
        await repository.persist(makeEncounter('therapist-stale', { uuid: 'enc-b', encryptedAudioPaths: ['/fixtures/b.dat'] }));
        await repository.persist(makeEncounter(therapistUuid, { uuid: 'enc-c', encryptedAudioPaths: ['/fixtures/c.dat'] }));

        await repository.reassignAllTo(therapistUuid);

        const encounters = await repository.listAll();
        expect(encounters.map((encounter) => encounter.getTherapistId())).toEqual([
            therapistUuid,
            therapistUuid,
            therapistUuid,
        ]);
        await close();
    });

    test('lets the stale therapist row be deleted without a foreign key failure', async () => {
        const { repository, therapistUuid, close } = await makeRepositoryWithStale();
        const em = repository.getEntityManager();
        await repository.persist(makeEncounter('therapist-stale', { uuid: 'enc-a', encryptedAudioPaths: ['/fixtures/a.dat'] }));

        await repository.reassignAllTo(therapistUuid);
        await em.nativeDelete(Therapist, { uuid: 'therapist-stale' });
        em.clear();

        expect(await em.findOne(Therapist, { uuid: 'therapist-stale' })).toBeNull();
        expect((await repository.findOne('enc-a'))?.getTherapistId()).toBe(therapistUuid);
        await close();
    });
});

describe('EncounterRepository getRankForPatient', () => {
    const makeRankRepository = async (): Promise<{
        repository: EncounterRepository;
        therapistUuid: string;
        patientUuid: string;
        close: () => Promise<void>;
    }> => {
        const orm = await createTestOrm([Therapist, Patient, Encounter, Transcription]);
        const therapist = new Therapist();
        const patient = new Patient();
        await orm.em.upsert(therapist);
        await orm.em.upsert(patient);

        return {
            repository: new EncounterRepository(orm.em, Encounter),
            therapistUuid: therapist.uuid,
            patientUuid: patient.uuid,
            close: () => orm.close(true),
        };
    };

    test('counts the patient encounters created up to this one, itself included', async () => {
        const { repository, therapistUuid, patientUuid, close } = await makeRankRepository();
        const at = (date: string): Partial<Encounter> => ({ patientId: patientUuid, createdAt: dayjs.utc(date) });
        await repository.persist(makeEncounter(therapistUuid, { uuid: 'enc-1', ...at('2026-01-01T10:00:00Z') }));
        const second = makeEncounter(therapistUuid, { uuid: 'enc-2', ...at('2026-02-01T10:00:00Z') });
        await repository.persist(second);
        await repository.persist(makeEncounter(therapistUuid, { uuid: 'enc-3', ...at('2026-03-01T10:00:00Z') }));
        await repository.persist(makeEncounter(therapistUuid, { uuid: 'enc-other', createdAt: dayjs.utc('2026-01-15T10:00:00Z') }));

        expect(await repository.getRankForPatient(second, patientUuid)).toBe(2);
        await close();
    });
});

describe('EncounterRepository completion', () => {
    const makeCompletionRepository = async (): Promise<{
        orm: Awaited<ReturnType<typeof createTestOrm>>;
        repository: EncounterRepository;
        encounter: Encounter;
    }> => {
        const orm = await createTestOrm([Therapist, Encounter, Transcription, QueueItem]);
        const therapist = new Therapist();
        await orm.em.upsert(therapist);
        const encounter = makeEncounter(therapist.uuid);
        await orm.em.upsert(encounter);
        const repository = orm.em.getRepository(Encounter) as unknown as EncounterRepository;

        return { orm, repository, encounter };
    };

    test('moves a transcribed encounter to its terminal status', async () => {
        const { orm, repository, encounter } = await makeCompletionRepository();

        await repository.markAsCompleted(encounter.getUuid());

        const reloaded = await repository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getStatus()).toBe(EncounterStatus.Completed);
        await orm.close(true);
    });

    test('leaves the FK of the managed queue items intact', async () => {
        const { orm, repository, encounter } = await makeCompletionRepository();
        const item = QueueItem.createForStep(
            encounter.getUuid(),
            '/audio/session.dat',
            StepKey.Vad,
            CursorUnit.Ms,
            ExecutionMode.Background,
        );
        await orm.em.persist(item);
        await orm.em.flush();
        const managedItems = await orm.em.find(QueueItem, { encounterId: encounter.getUuid() });

        await repository.markAsCompleted(encounter.getUuid());

        const reloadedItems = await orm.em.find(QueueItem, { encounterId: encounter.getUuid() });
        expect(reloadedItems[0]?.getEncounterId()).toBe(encounter.getUuid());
        expect(managedItems[0]?.getEncounterId()).toBe(encounter.getUuid());
        await orm.close(true);
    });

    test('is a no-op for an encounter that no longer exists', async () => {
        const { orm, repository } = await makeCompletionRepository();

        await expect(repository.markAsCompleted('missing-encounter')).resolves.toBeUndefined();
        await orm.close(true);
    });
});

describe('EncounterRepository comparable history', () => {
    const makeHistoryRepository = async (): Promise<{
        orm: Awaited<ReturnType<typeof createTestOrm>>;
        repository: EncounterRepository;
        therapistUuid: string;
    }> => {
        const orm = await createTestOrm(ENTITY_CLASSES);
        const therapist = new Therapist();
        await orm.em.upsert(therapist);
        await orm.em.upsert(new Patient({ uuid: 'patient-1' }));

        return { orm, repository: new EncounterRepository(orm.em, Encounter), therapistUuid: therapist.uuid };
    };

    const persistHistoryEncounter = async (
        orm: Awaited<ReturnType<typeof createTestOrm>>,
        therapistUuid: string,
        uuid: string,
        dayOffset: number,
        signalToNoiseDb: number | null,
        deviceModel: string,
    ): Promise<Encounter> => {
        const encounter = new Encounter({
            uuid,
            therapistId: therapistUuid,
            patientId: 'patient-1',
            createdAt: dayjs.utc('2026-01-01T10:00:00Z').add(dayOffset, 'day'),
            totalDuration: 600_000,
        });
        orm.em.persist(encounter);
        orm.em.persist(new EncounterAcousticQuality({ encounterId: uuid, signalToNoiseDb, deviceModel }));
        await orm.em.flush();

        return encounter;
    };

    test('findComparableHistory keeps only the same-device encounters above the floor, strictly before the date', async () => {
        const { orm, repository, therapistUuid } = await makeHistoryRepository();
        await persistHistoryEncounter(orm, therapistUuid, 'before-1', 1, 20, 'Pixel 10a');
        await persistHistoryEncounter(orm, therapistUuid, 'noisy', 2, 5, 'Pixel 10a');
        await persistHistoryEncounter(orm, therapistUuid, 'other-device', 3, 20, 'iPhone 16');
        await persistHistoryEncounter(orm, therapistUuid, 'after', 11, 20, 'Pixel 10a');

        const history = await repository.findComparableHistory(
            'patient-1',
            dayjs.utc('2026-01-01T10:00:00Z').add(10, 'day'),
            'Pixel 10a',
            12,
        );

        expect(history.map((encounter) => encounter.getUuid())).toEqual(['before-1']);
        await orm.close(true);
    });

    test('findMostRecentComparableDeviceModel returns the device of the most recent comparable encounter', async () => {
        const { orm, repository, therapistUuid } = await makeHistoryRepository();
        await persistHistoryEncounter(orm, therapistUuid, 'before-1', 1, 20, 'Pixel 10a');
        await persistHistoryEncounter(orm, therapistUuid, 'noisy-recent', 9, 3, 'iPhone 16');

        const deviceModel = await repository.findMostRecentComparableDeviceModel(
            'patient-1',
            dayjs.utc('2026-01-01T10:00:00Z').add(10, 'day'),
            12,
        );

        expect(deviceModel).toBe('Pixel 10a');
        await orm.close(true);
    });

    test('findMostRecentComparableDeviceModel returns an empty model without comparable history', async () => {
        const { orm, repository, therapistUuid } = await makeHistoryRepository();
        await persistHistoryEncounter(orm, therapistUuid, 'noisy', 1, 3, 'iPhone 16');

        const deviceModel = await repository.findMostRecentComparableDeviceModel(
            'patient-1',
            dayjs.utc('2026-01-01T10:00:00Z').add(10, 'day'),
            12,
        );

        expect(deviceModel).toBe('');
        await orm.close(true);
    });
});

describe('EncounterRepository provisional confirmation', () => {
    const makeProvisionalOrm = async () => {
        const orm = await createTestOrm([Therapist, Encounter, Patient]);
        const repository = new EncounterRepository(orm.em, Encounter);
        const therapist = new Therapist();
        await orm.em.upsert(therapist);
        return { orm, repository, therapistUuid: therapist.uuid };
    };

    const makePatient = (uuid: string, data: Partial<Patient> = {}): Patient =>
        new Patient({
            uuid,
            biocode: [1, 0],
            biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
            displayRank: 1,
            ...data,
        });

    const makeProvisionalEncounter = (therapistUuid: string, patientId: string, suggestedPatientId: string | null): Encounter =>
        new Encounter({ uuid: 'enc-provisional', therapistId: therapistUuid, patientId, suggestedPatientId });

    test('confirmProvisionalPatient confirms the provisional patient and clears the suggestion', async () => {
        const { orm, repository, therapistUuid } = await makeProvisionalOrm();
        await orm.em.upsert(makePatient('patient-provisional', { isConfirmed: false }));
        const encounter = makeProvisionalEncounter(therapistUuid, 'patient-provisional', 'patient-candidate');
        await orm.em.upsert(encounter);
        await orm.em.flush();

        await repository.confirmProvisionalPatient('enc-provisional');

        const fork = orm.em.fork();
        const storedEncounter = await fork.findOne(Encounter, { uuid: 'enc-provisional' });
        const storedPatient = await fork.findOne(Patient, { uuid: 'patient-provisional' });
        expect(storedEncounter?.getSuggestedPatientId()).toBeNull();
        expect(storedPatient?.getIsConfirmed()).toBe(true);
        await orm.close(true);
    });

    test('confirmProvisionalPatient clears the suggestion on every encounter of the patient', async () => {
        const { orm, repository, therapistUuid } = await makeProvisionalOrm();
        await orm.em.upsert(makePatient('patient-provisional', { isConfirmed: false }));
        await orm.em.upsert(makeProvisionalEncounter(therapistUuid, 'patient-provisional', 'patient-candidate'));
        await orm.em.upsert(
            new Encounter({
                uuid: 'enc-second',
                therapistId: therapistUuid,
                patientId: 'patient-provisional',
                suggestedPatientId: 'patient-candidate',
            }),
        );
        await orm.em.flush();

        await repository.confirmProvisionalPatient('enc-provisional');

        const fork = orm.em.fork();
        const storedSecond = await fork.findOne(Encounter, { uuid: 'enc-second' });
        const storedPatient = await fork.findOne(Patient, { uuid: 'patient-provisional' });
        expect(storedSecond?.getSuggestedPatientId()).toBeNull();
        expect(storedPatient?.getIsConfirmed()).toBe(true);
        await orm.close(true);
    });

    test('confirmProvisionalPatient keeps an already confirmed patient confirmed', async () => {
        const { orm, repository, therapistUuid } = await makeProvisionalOrm();
        await orm.em.upsert(makePatient('patient-confirmed', { isConfirmed: true }));
        await orm.em.upsert(makeProvisionalEncounter(therapistUuid, 'patient-confirmed', null));
        await orm.em.flush();

        await repository.confirmProvisionalPatient('enc-provisional');

        const storedPatient = await orm.em.fork().findOne(Patient, { uuid: 'patient-confirmed' });
        expect(storedPatient?.getIsConfirmed()).toBe(true);
        await orm.close(true);
    });

    test('confirmProvisionalPatient clears the suggestion without a patient', async () => {
        const { orm, repository, therapistUuid } = await makeProvisionalOrm();
        await orm.em.upsert(makeProvisionalEncounter(therapistUuid, null as unknown as string, 'patient-candidate'));
        await orm.em.flush();

        await repository.confirmProvisionalPatient('enc-provisional');

        const storedEncounter = await orm.em.fork().findOne(Encounter, { uuid: 'enc-provisional' });
        expect(storedEncounter?.getSuggestedPatientId()).toBeNull();
        await orm.close(true);
    });

    test('confirmProvisionalPatient rejects an unknown encounter', async () => {
        const { orm, repository } = await makeProvisionalOrm();

        await expect(repository.confirmProvisionalPatient('enc-missing')).rejects.toThrow(EncounterNotFoundException);
        await orm.close(true);
    });

    test('reassignPatientAndPruneProvisional moves the encounter, merges the weighted biocode and prunes the provisional', async () => {
        const { orm, repository, therapistUuid } = await makeProvisionalOrm();
        await orm.em.upsert(makePatient('patient-first', { displayRank: 1 }));
        await orm.em.upsert(
            makePatient('patient-target', {
                biocode: [1, 0],
                biocodeWeight: 1,
                displayRank: 2,
            }),
        );
        await orm.em.upsert(
            makePatient('patient-provisional', {
                biocode: [0, 1],
                biocodeWeight: 3,
                displayRank: 3,
                isConfirmed: false,
            }),
        );
        await orm.em.upsert(makeProvisionalEncounter(therapistUuid, 'patient-provisional', 'patient-target'));
        await orm.em.flush();
        const patientRepository = orm.em.fork().getRepository(Patient);

        await repository.reassignPatientAndPruneProvisional('enc-provisional', 'patient-target');

        const fork = orm.em.fork();
        const storedEncounter = await fork.findOne(Encounter, { uuid: 'enc-provisional' });
        const storedTarget = await fork.findOne(Patient, { uuid: 'patient-target' });
        const storedProvisional = await fork.findOne(Patient, { uuid: 'patient-provisional' });
        expect(storedEncounter?.getPatientId()).toBe('patient-target');
        expect(storedEncounter?.getSuggestedPatientId()).toBeNull();
        expect(storedTarget?.getBiocode()[0]).toBeCloseTo(0.316228, 5);
        expect(storedTarget?.getBiocode()[1]).toBeCloseTo(0.948683, 5);
        expect(storedTarget?.getBiocodeWeight()).toBe(4);
        expect(storedProvisional).toBeNull();
        expect(await patientRepository.getCreationRank('patient-first')).toBe(1);
        expect(await patientRepository.getCreationRank('patient-target')).toBe(2);
        await orm.close(true);
    });

    test('reassignPatientAndPruneProvisional moves every encounter of a multi-session provisional and prunes it', async () => {
        const { orm, repository, therapistUuid } = await makeProvisionalOrm();
        await orm.em.upsert(makePatient('patient-target', { displayRank: 1 }));
        await orm.em.upsert(
            makePatient('patient-provisional', { displayRank: 2, isConfirmed: false, biocodeWeight: 1 }),
        );
        await orm.em.upsert(makeProvisionalEncounter(therapistUuid, 'patient-provisional', 'patient-target'));
        await orm.em.upsert(
            new Encounter({
                uuid: 'enc-other',
                therapistId: therapistUuid,
                patientId: 'patient-provisional',
                suggestedPatientId: 'patient-candidate',
            }),
        );
        await orm.em.flush();

        await repository.reassignPatientAndPruneProvisional('enc-provisional', 'patient-target');

        const fork = orm.em.fork();
        expect(await fork.findOne(Patient, { uuid: 'patient-provisional' })).toBeNull();
        const storedOther = await fork.findOne(Encounter, { uuid: 'enc-other' });
        expect(storedOther?.getPatientId()).toBe('patient-target');
        expect(storedOther?.getSuggestedPatientId()).toBeNull();
        const storedTarget = await fork.findOne(Patient, { uuid: 'patient-target' });
        expect(storedTarget?.getBiocodeWeight()).toBe(2);
        await orm.close(true);
    });

    test('reassignPatientAndPruneProvisional skips the merge when the models are incompatible', async () => {
        const { orm, repository, therapistUuid } = await makeProvisionalOrm();
        await orm.em.upsert(makePatient('patient-target', { biocode: [1, 0], biocodeWeight: 1 }));
        await orm.em.upsert(
            makePatient('patient-provisional', {
                biocode: [0, 1],
                biocodeModelVersion: 'speaker-campp@1.1.0',
                biocodeWeight: 3,
                isConfirmed: false,
                displayRank: 2,
            }),
        );
        await orm.em.upsert(makeProvisionalEncounter(therapistUuid, 'patient-provisional', null));
        await orm.em.flush();

        await repository.reassignPatientAndPruneProvisional('enc-provisional', 'patient-target');

        const fork = orm.em.fork();
        const storedTarget = await fork.findOne(Patient, { uuid: 'patient-target' });
        expect(storedTarget?.getBiocode()).toEqual([1, 0]);
        expect(storedTarget?.getBiocodeWeight()).toBe(1);
        expect(await fork.findOne(Patient, { uuid: 'patient-provisional' })).toBeNull();
        await orm.close(true);
    });

    test('reassignPatientAndPruneProvisional rejects a missing target or a provisional target', async () => {
        const { orm, repository, therapistUuid } = await makeProvisionalOrm();
        await orm.em.upsert(makePatient('patient-target', { isConfirmed: true }));
        await orm.em.upsert(makePatient('patient-other-provisional', { isConfirmed: false, displayRank: 2 }));
        await orm.em.upsert(makeProvisionalEncounter(therapistUuid, 'patient-target', null));
        await orm.em.flush();

        await expect(
            repository.reassignPatientAndPruneProvisional('enc-provisional', 'patient-missing'),
        ).rejects.toThrow(PatientNotFoundException);
        await expect(
            repository.reassignPatientAndPruneProvisional('enc-provisional', 'patient-other-provisional'),
        ).rejects.toThrow(PipelineException);
        await orm.close(true);
    });
});

describe('EncounterRepository attachPatient suggestion', () => {
    test('stores the suggested patient with the attachment and never overwrites an existing one', async () => {
        const orm = await createTestOrm([Therapist, Encounter, Patient]);
        const repository = new EncounterRepository(orm.em, Encounter);
        const therapist = new Therapist();
        await orm.em.upsert(therapist);
        await orm.em.upsert(new Patient({ uuid: 'patient-provisional' }));
        const encounter = new Encounter({ uuid: 'enc-1', therapistId: therapist.uuid });
        await orm.em.upsert(encounter);
        await orm.em.flush();

        await repository.attachPatient(encounter, 'patient-provisional', 'patient-suggested');
        await repository.attachPatient(encounter, 'patient-other', 'patient-other-suggested');

        const stored = await orm.em.fork().findOne(Encounter, { uuid: 'enc-1' });
        expect(stored?.getPatientId()).toBe('patient-provisional');
        expect(stored?.getSuggestedPatientId()).toBe('patient-suggested');
        await orm.close(true);
    });
});

describe('EncounterRepository shared identity coherence', () => {
    const makeLogger = (): AppLogger =>
        ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

    const makeConfirmedPatient = (uuid: string, displayRank: number): Patient =>
        new Patient({
            uuid,
            biocode: [1, 0],
            biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
            biocodeWeight: 1,
            displayRank,
            isConfirmed: true,
        });

    test('keeps the cached sibling encounter and pseudonym after a PatientMatcher silent attachment', async () => {
        const orm = await createTestOrm([Therapist, Encounter, Patient]);
        const encounterRepository = new EncounterRepository(orm.em, Encounter);
        const patientRepository = new PatientRepository(orm.em, Patient);
        const therapist = new Therapist();
        await orm.em.upsert(therapist);
        await orm.em.upsert(makeConfirmedPatient('patient-1', 1));
        await orm.em.upsert(
            new Encounter({ uuid: 'enc-sibling', therapistId: therapist.uuid, patientId: 'patient-1' }),
        );
        await orm.em.upsert(new Encounter({ uuid: 'enc-new', therapistId: therapist.uuid }));
        await orm.em.flush();
        // the shared entity manager caches the sibling and the patient, as the screens do
        expect((await encounterRepository.findOne({ uuid: 'enc-sibling' }))?.getPatientId()).toBe('patient-1');
        expect(await patientRepository.getCreationRank('patient-1')).toBe(1);
        const newEncounter = await encounterRepository.findOne({ uuid: 'enc-new' });

        await new PatientMatcher(patientRepository, encounterRepository, makeLogger()).attachMatchingPatient(
            newEncounter as Encounter,
            new Biocode([1, 0], 1),
            60_000,
        );

        const sibling = await encounterRepository.findOne({ uuid: 'enc-sibling' });
        const attached = await encounterRepository.findOne({ uuid: 'enc-new' });
        expect(sibling?.getPatientId()).toBe('patient-1');
        expect(attached?.getPatientId()).toBe('patient-1');
        expect(await patientRepository.getCreationRank('patient-1')).toBe(1);
        await orm.close(true);
    });

    test('keeps the cached sibling encounter attached after a reassignment prunes the provisional patient', async () => {
        const orm = await createTestOrm([Therapist, Encounter, Patient]);
        const encounterRepository = new EncounterRepository(orm.em, Encounter);
        const patientRepository = new PatientRepository(orm.em, Patient);
        const therapist = new Therapist();
        await orm.em.upsert(therapist);
        await orm.em.upsert(makeConfirmedPatient('patient-1', 1));
        await orm.em.upsert(
            new Patient({
                uuid: 'patient-provisional',
                biocode: [0, 1],
                biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
                displayRank: 2,
                isConfirmed: false,
            }),
        );
        await orm.em.upsert(
            new Encounter({ uuid: 'enc-sibling', therapistId: therapist.uuid, patientId: 'patient-1' }),
        );
        await orm.em.upsert(
            new Encounter({
                uuid: 'enc-provisional',
                therapistId: therapist.uuid,
                patientId: 'patient-provisional',
                suggestedPatientId: 'patient-1',
            }),
        );
        await orm.em.flush();
        // the shared entity manager caches the sibling encounter, as the encounter screen does
        expect((await encounterRepository.findOne({ uuid: 'enc-sibling' }))?.getPatientId()).toBe('patient-1');

        await encounterRepository.reassignPatientAndPruneProvisional('enc-provisional', 'patient-1');

        const sibling = await encounterRepository.findOne({ uuid: 'enc-sibling' });
        const moved = await encounterRepository.findOne({ uuid: 'enc-provisional' });
        expect(sibling?.getPatientId()).toBe('patient-1');
        expect(moved?.getPatientId()).toBe('patient-1');
        expect(await patientRepository.getCreationRank('patient-1')).toBe(1);
        await orm.close(true);
    });
});

describe('EncounterRepository findByUuids', () => {
    test('returns the matching encounters and nothing for an empty list', async () => {
        const orm = await createTestOrm([Therapist, Encounter, Patient]);
        const repository = new EncounterRepository(orm.em, Encounter);
        const therapist = new Therapist();
        await orm.em.upsert(therapist);
        await orm.em.upsert(new Encounter({ uuid: 'enc-1', therapistId: therapist.uuid }));
        await orm.em.upsert(new Encounter({ uuid: 'enc-2', therapistId: therapist.uuid }));
        await orm.em.flush();

        const found = await repository.findByUuids(['enc-1', 'missing']);

        expect(found.map((encounter) => encounter.getUuid())).toEqual(['enc-1']);
        expect(await repository.findByUuids([])).toEqual([]);
        await orm.close(true);
    });
});
