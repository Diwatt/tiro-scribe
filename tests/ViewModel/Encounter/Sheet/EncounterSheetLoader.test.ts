jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
    Encounter,
    EncounterPatientVerdict,
    EncounterSummary,
    NamedPatient,
    NumberedPatient,
    Patient,
    QueueItem,
    QueueItemStatus,
    SpeakerAttribution,
    SpeechTurn,
    StepKey,
    Transcription,
} from '@/Entity';
import type { AppLogger } from '@/Core/AppLogger';
import { type EncryptedAudioPresence, EncounterProcessingStatusKind } from '@/Pipeline';
import type {
    EncounterProsodyComparator,
    EncounterProsodyComparison,
    VoiceHistory,
    VoiceHistoryLoader,
} from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { EncounterSheetLoader } from '@/ViewModel/Encounter/Sheet/EncounterSheetLoader';
import { RepositoryCollection } from '@/ViewModel/Encounter/Sheet/Value/RepositoryCollection';
import type { LoadedEncounter } from '@/ViewModel/Encounter/Sheet/Value/LoadedEncounter';
import { VoiceVerdict } from '@/ViewModel/Encounter/Sheet/Value/VoiceVerdict';
import type { MeasuredVoice } from '@/ViewModel/Encounter/Sheet/Value/MeasuredVoice';
import { SummaryVerdict } from '@/ViewModel/Encounter/Sheet/Value/SummaryVerdict';
import type { WrittenSummary } from '@/ViewModel/Encounter/Sheet/Value/WrittenSummary';

dayjs.extend(utc);

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

const encounterRepositoryMock = {
    findOne: jest.fn(),
    findTranscription: jest.fn(),
    findEncounterSummary: jest.fn(async (): Promise<EncounterSummary | null> => null),
    findByPatient: jest.fn(async (): Promise<Encounter[]> => []),
    getRankForPatient: jest.fn(async (): Promise<number> => 1),
};

const patientRepositoryMock = {
    findOne: jest.fn(async (): Promise<Patient | null> => null),
    getCreationRank: jest.fn(async (): Promise<number | null> => null),
};

const queueItemRepositoryMock = {
    findByEncounter: jest.fn(),
};

const prosodyComparatorMock = {
    compare: jest.fn(
        async (): Promise<EncounterProsodyComparison> => ({ measures: [] }) as unknown as EncounterProsodyComparison,
    ),
};

const voiceHistoryLoaderMock = {
    load: jest.fn(async (): Promise<VoiceHistory> => ({}) as unknown as VoiceHistory),
};

const encryptedAudioPresenceMock = (isAudioDestroyed = false) => ({
    isAudioDestroyed: jest.fn(() => isAudioDestroyed),
});

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (patientId: string | null = null): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid: ENCOUNTER_UUID,
        patientId,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeSpeechTurn = (speakerLabel: string, startTimeMs: number, text: string): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, startTimeMs + 1_500, text, 0.9, new SpeakerAttribution(speakerLabel));

const buildLoader = (options: { encryptedAudioPresence?: unknown } = {}): EncounterSheetLoader => {
    const identityReader = new PatientIdentityReader(patientRepositoryMock as unknown as PatientRepository);
    const confirmationReader = new PatientConfirmationReader(
        encounterRepositoryMock as unknown as EncounterRepository,
        patientRepositoryMock as unknown as PatientRepository,
        identityReader,
    );

    return new EncounterSheetLoader(
        mockLogger,
        new RepositoryCollection(
            encounterRepositoryMock as unknown as EncounterRepository,
            patientRepositoryMock as unknown as PatientRepository,
            queueItemRepositoryMock as unknown as QueueItemRepository,
        ),
        prosodyComparatorMock as unknown as EncounterProsodyComparator,
        voiceHistoryLoaderMock as unknown as VoiceHistoryLoader,
        (options.encryptedAudioPresence ?? encryptedAudioPresenceMock()) as unknown as EncryptedAudioPresence,
        confirmationReader,
        identityReader,
    );
};

const getNumberedSubject = (loaded: LoadedEncounter): NumberedPatient => {
    const subject = loaded.attributedSubject.subject;
    if (!(subject instanceof NumberedPatient)) {
        throw new Error('Expected a numbered subject');
    }

    return subject;
};

const getWrittenSummary = (loaded: { summary: { verdict: SummaryVerdict; summary?: EncounterSummary } }) => {
    const summary = loaded.summary;
    if (summary.verdict !== SummaryVerdict.Written) {
        throw new Error('Expected a written summary');
    }

    return summary as WrittenSummary;
};

const getMeasuredVoice = (loaded: { voice: { verdict: VoiceVerdict; prosody?: EncounterProsodyComparison; history?: VoiceHistory } }) => {
    const voice = loaded.voice;
    if (voice.verdict !== VoiceVerdict.Measured) {
        throw new Error('Expected a measured voice');
    }

    return voice as MeasuredVoice;
};

describe('EncounterSheetLoader', () => {
    it('exposes the loaded encounter and its raw speech turns', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(
            new Transcription({
                encounterId: ENCOUNTER_UUID,
                speechTurns: [makeSpeechTurn('therapist', 134_000, 'How has the week been?')],
            }),
        );
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(encounterRepositoryMock.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });
        expect(loaded.encounter.getUuid()).toBe(ENCOUNTER_UUID);
        expect(loaded.speechTurns).toHaveLength(1);
        expect(loaded.speechTurns[0].speakerLabel).toBe('therapist');
        expect(loaded.speechTurns[0].text).toBe('How has the week been?');
        expect(loaded.speechTurns[0].startTime).toBe(134_000);
        expect(loaded.queue.status).toBe(EncounterProcessingStatusKind.Waiting);
    });

    it('exposes the persisted clinical summary', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
        const summary = new EncounterSummary({
            encounterId: ENCOUNTER_UUID,
            text: 'Le patient dort mal.',
            isComplete: true,
        });
        encounterRepositoryMock.findEncounterSummary.mockResolvedValueOnce(summary);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(encounterRepositoryMock.findEncounterSummary).toHaveBeenCalledWith(ENCOUNTER_UUID);
        expect(getWrittenSummary(loaded).summary).toBe(summary);
    });

    it('exposes the prosody report of the encounter', async () => {
        const encounter = makeEncounter();
        encounterRepositoryMock.findOne.mockResolvedValue(encounter);
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
        const report = { measures: [] } as unknown as EncounterProsodyComparison;
        prosodyComparatorMock.compare.mockResolvedValueOnce(report);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(prosodyComparatorMock.compare).toHaveBeenCalledWith(encounter);
        expect(getMeasuredVoice(loaded).prosody).toBe(report);
    });

    it('keeps the encounter sheet readable when the prosody cannot be read', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
        prosodyComparatorMock.compare.mockRejectedValueOnce(new Error('no prosody rows'));

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.voice.verdict).toBe(VoiceVerdict.Unmeasured);
        expect(mockLogger.warn).toHaveBeenCalledWith('[EncounterSheetLoader] voice unreadable', {
            uuid: ENCOUNTER_UUID,
            message: 'no prosody rows',
        });
    });

    it('exposes the voice history alongside the prosody report', async () => {
        const encounter = makeEncounter();
        encounterRepositoryMock.findOne.mockResolvedValue(encounter);
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
        voiceHistoryLoaderMock.load.mockResolvedValueOnce('history' as unknown as VoiceHistory);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(voiceHistoryLoaderMock.load).toHaveBeenCalledWith(encounter, expect.any(Array));
        expect(getMeasuredVoice(loaded).history).toBe('history');
    });

    it('keeps the encounter sheet readable when the voice history cannot be read', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
        voiceHistoryLoaderMock.load.mockRejectedValueOnce(new Error('history failed'));

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.voice.verdict).toBe(VoiceVerdict.Unmeasured);
        expect(mockLogger.warn).toHaveBeenCalledWith('[EncounterSheetLoader] voice unreadable', {
            uuid: ENCOUNTER_UUID,
            message: 'history failed',
        });
    });

    it('exposes the patient creation rank that names the encounter sheet subject', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-a'));
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        patientRepositoryMock.findOne.mockResolvedValueOnce(new Patient({ uuid: 'patient-a' }));
        patientRepositoryMock.getCreationRank.mockResolvedValueOnce(4);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(patientRepositoryMock.getCreationRank).toHaveBeenCalledWith('patient-a');
        expect(getNumberedSubject(loaded).patientRank).toBe(4);
    });

    it('leaves no subject when the encounter has no patient', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(patientRepositoryMock.getCreationRank).not.toHaveBeenCalled();
        expect(loaded.attributedSubject.subject).toBeNull();
    });

    it('leaves no subject when the patient row is missing', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-missing'));
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        patientRepositoryMock.findOne.mockResolvedValueOnce(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.attributedSubject.subject).toBeNull();
    });

    it('leaves no subject when the patient rank cannot be read', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-a'));
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        patientRepositoryMock.findOne.mockResolvedValueOnce(new Patient({ uuid: 'patient-a' }));
        patientRepositoryMock.getCreationRank.mockResolvedValueOnce(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.attributedSubject.subject).toBeNull();
    });

    it('reads the subject by the memorable label of its patient', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-a'));
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        patientRepositoryMock.findOne.mockResolvedValueOnce(
            new Patient({ uuid: 'patient-a', displayRank: 4, memorableLabel: "L'homme aux loups" }),
        );
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(patientRepositoryMock.findOne).toHaveBeenCalledWith({ uuid: 'patient-a' });
        expect(loaded.attributedSubject.subject).toBeInstanceOf(NamedPatient);
        expect((loaded.attributedSubject.subject as NamedPatient).label).toBe("L'homme aux loups");
        expect(loaded.attributedSubject.subject?.verdict).toBe(EncounterPatientVerdict.Named);
    });

    it('keeps the numbered subject when the memorable label is blank', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-a'));
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        patientRepositoryMock.findOne.mockResolvedValueOnce(new Patient({ uuid: 'patient-a', memorableLabel: '   ' }));
        patientRepositoryMock.getCreationRank.mockResolvedValueOnce(4);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(getNumberedSubject(loaded).patientRank).toBe(4);
    });

    it('exposes the encounter rank its patient reached', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-a'));
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        patientRepositoryMock.findOne.mockResolvedValueOnce(new Patient({ uuid: 'patient-a' }));
        patientRepositoryMock.getCreationRank.mockResolvedValueOnce(4);
        encounterRepositoryMock.getRankForPatient.mockResolvedValueOnce(12);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.attributedSubject.rank).toBe(12);
    });

    it('keeps empty turns when the encounter has no transcription yet', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.speechTurns).toHaveLength(0);
        expect(loaded.queue.status).toBe(EncounterProcessingStatusKind.Waiting);
    });

    it('a half-processed queue shows the encounter processing, never transcribed', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(
            new Transcription({
                encounterId: ENCOUNTER_UUID,
                speechTurns: [makeSpeechTurn('patient', 10_000, 'Rather better.')],
            }),
        );
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([
            new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
            new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.AsrSegmentPlanning, status: QueueItemStatus.Pending }),
            new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Pending }),
        ]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.queue.status).toBe(EncounterProcessingStatusKind.Processing);
    });

    it('a fully completed queue shows the encounter transcribed', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([
            new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
            new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.AsrSegmentPlanning, status: QueueItemStatus.Completed }),
            new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Completed }),
        ]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.queue.status).toBe(EncounterProcessingStatusKind.Transcribed);
    });

    it('marks the audio destroyed only once it is consumed and gone from disk', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader({ encryptedAudioPresence: encryptedAudioPresenceMock(true) }).load(
            ENCOUNTER_UUID,
        );

        expect(loaded.queue.isAudioDestroyed).toBe(true);
    });

    it('flags the voice to confirm on a provisional single-encounter patient', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-1'));
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        encounterRepositoryMock.findByPatient.mockResolvedValue([makeEncounter('patient-1')]);
        patientRepositoryMock.findOne.mockResolvedValue(new Patient({ uuid: 'patient-1', isConfirmed: false }));
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.needsVoiceConfirmation).toBe(true);
    });

    it('does not flag a confirmed patient', async () => {
        encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-1'));
        encounterRepositoryMock.findTranscription.mockResolvedValue(null);
        encounterRepositoryMock.findByPatient.mockResolvedValue([makeEncounter('patient-1')]);
        patientRepositoryMock.findOne.mockResolvedValue(new Patient({ uuid: 'patient-1', isConfirmed: true }));
        queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

        const loaded = await buildLoader().load(ENCOUNTER_UUID);

        expect(loaded.needsVoiceConfirmation).toBe(false);
    });
});
