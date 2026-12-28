jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { Encounter, EncounterSummary, Patient, SpeechTurn, Transcription } from '@/Entity';
import { Localization } from '@/Localization';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { PatientFormatter, PatientStatus, PatientSummary } from '@/ViewData';
import type { PatientListState } from '@/State/Patient/PatientListState';
import { VoiceIdentificationLoader } from '@/State/Voice/VoiceIdentificationLoader';
import { VoiceIdentificationState } from '@/State/Voice/VoiceIdentificationState';

dayjs.extend(utc);

const localization = new Localization();
const screenFormatter = new EncounterScreenFormatter(localization, new TurnTimingResolver());
const patientFormatter = new PatientFormatter(localization, screenFormatter);

const CONFIRMED = new Patient({
    uuid: 'patient-confirmed',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
    displayRank: 1,
    isConfirmed: true,
    memorableLabel: 'The wolf man',
});
const PROVISIONAL = new Patient({
    uuid: 'patient-provisional',
    createdAt: dayjs.utc('2026-02-01T10:00:00Z'),
    displayRank: 2,
    isConfirmed: false,
});
const FIRST_SUBJECT = new Patient({
    uuid: 'patient-first',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
    displayRank: 1,
    isConfirmed: true,
});

const makeEncounter = (overrides: Partial<Encounter> = {}): Encounter =>
    new Encounter({ therapistId: 'therapist-1',
        uuid: 'enc-1',
        patientId: PROVISIONAL.uuid,
        createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
        totalDuration: 1_800_000,
        suggestedPatientId: CONFIRMED.uuid,
        ...overrides,
    });

const FULL_SUMMARY = new EncounterSummary({
    encounterId: 'enc-1',
    text: 'First paragraph.\n\nSecond paragraph.',
    isComplete: true,
});

interface StateOptions {
    encounter?: Encounter | null;
    patient?: Patient | null;
    patients?: readonly Patient[];
    summary?: EncounterSummary | null;
    transcription?: Transcription | null;
    proposedNames?: readonly string[];
    suggestionFailure?: boolean;
}

interface StateMocks {
    state: VoiceIdentificationState;
    appRouter: { back: jest.Mock; push: jest.Mock; replace: jest.Mock };
    encounterRepository: {
        findOne: jest.Mock;
        findEncounterSummary: jest.Mock;
        findTranscription: jest.Mock;
        confirmProvisionalPatient: jest.Mock;
        reassignPatientAndPruneProvisional: jest.Mock;
    };
    patientRepository: { findOne: jest.Mock; findAllInCreationOrder: jest.Mock; setMemorableLabel: jest.Mock };
    patientListState: { load: jest.Mock; patients: { get: () => readonly PatientSummary[] } };
    suggest: jest.Mock;
}

const SUMMARY_PATIENT_SUMMARIES = [
    new PatientSummary('patient-confirmed', 'The wolf man', '', '2 encounters', PatientStatus.None, ''),
    new PatientSummary('patient-provisional', 'Subject 2', '', '1 encounter', PatientStatus.NewVoice, 'New voice'),
    new PatientSummary('patient-other', 'Subject 3', '', '1 encounter', PatientStatus.None, ''),
];

const makeState = (options: StateOptions = {}): StateMocks => {
    const encounter = 'encounter' in options ? options.encounter : makeEncounter();
    const patient = 'patient' in options ? options.patient : PROVISIONAL;
    const patients = options.patients ?? [PROVISIONAL, CONFIRMED];
    const summary = 'summary' in options ? options.summary : FULL_SUMMARY;
    const transcription = options.transcription ?? null;
    const appRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
    const encounterRepository = {
        findOne: jest.fn(async (): Promise<Encounter | null> => encounter ?? null),
        findEncounterSummary: jest.fn(async (): Promise<EncounterSummary | null> => summary ?? null),
        findTranscription: jest.fn(async (): Promise<Transcription | null> => transcription ?? null),
        confirmProvisionalPatient: jest.fn(async () => {}),
        reassignPatientAndPruneProvisional: jest.fn(async () => {}),
    };
    const patientRepository = {
        findOne: jest.fn(async (): Promise<Patient | null> => patient ?? null),
        findAllInCreationOrder: jest.fn(async (): Promise<readonly Patient[]> => patients),
        setMemorableLabel: jest.fn(async () => {}),
    };
    const patientListState = {
        load: jest.fn(async () => {}),
        patients: { get: (): readonly PatientSummary[] => SUMMARY_PATIENT_SUMMARIES },
    };
    const suggest = options.suggestionFailure
        ? jest.fn(async (): Promise<readonly string[]> => {
              throw new Error('suggestion failed');
          })
        : jest.fn(async (): Promise<readonly string[]> => options.proposedNames ?? ['The open door', 'The long winter', 'The wolf man']);
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const loader = new VoiceIdentificationLoader(
        encounterRepository as unknown as EncounterRepository,
        patientRepository as unknown as PatientRepository,
        screenFormatter,
        patientFormatter,
    );
    const state = new VoiceIdentificationState(
        logger,
        appRouter as unknown as AppRouter,
        encounterRepository as unknown as EncounterRepository,
        patientRepository as unknown as PatientRepository,
        patientListState as unknown as PatientListState,
        { suggest } as never,
        loader,
        localization,
    );

    return { state, appRouter, encounterRepository, patientRepository, patientListState, suggest };
};

const assignableState = (): StateMocks => {
    const context = makeState();
    return context;
};

describe('VoiceIdentificationState', () => {
    describe('load', () => {
        it('settles when the encounter no longer exists', async () => {
            const { state } = makeState({ encounter: null });

            await state.load('enc-missing');

            expect(state.snapshot$.get().isSettled).toBe(true);
        });

        it('settles when the encounter carries no subject', async () => {
            const { state } = makeState({ encounter: makeEncounter({ patientId: null }) });

            await state.load('enc-1');

            expect(state.snapshot$.get().isSettled).toBe(true);
        });

        it('settles when the attached subject is unknown', async () => {
            const { state } = makeState({ patient: null });

            await state.load('enc-1');

            expect(state.snapshot$.get().isSettled).toBe(true);
        });

        it('settles when the subject is already confirmed and named', async () => {
            const { state } = makeState({
                encounter: makeEncounter({ patientId: CONFIRMED.uuid }),
                patient: CONFIRMED,
            });

            await state.load('enc-1');

            expect(state.snapshot$.get().isSettled).toBe(true);
        });

        it('reports a load failure without settling', async () => {
            const { state, encounterRepository } = makeState();
            encounterRepository.findOne.mockRejectedValue(new Error('database locked'));

            await state.load('enc-1');

            expect(state.snapshot$.get().error).toBe('database locked');
            expect(state.snapshot$.get().isSettled).toBe(false);
        });

        it('exposes the recap, the pseudonym and the closest named subject', async () => {
            const encounter = makeEncounter();
            const { state } = makeState({ encounter });

            await state.load('enc-1');

            const snapshot = state.snapshot$.get();
            expect(snapshot.encounterTitle).toBe(screenFormatter.getTitleOf(encounter.getCreatedAt()));
            expect(snapshot.durationLabel).toBe(screenFormatter.getDurationOf(1_800_000));
            expect(snapshot.summaryParagraphs).toEqual(['First paragraph.', 'Second paragraph.']);
            expect(snapshot.pseudonym).toBe(patientFormatter.getPseudonymOf(2));
            expect(snapshot.closestPatientId).toBe(CONFIRMED.uuid);
            expect(snapshot.closestPatientName).toBe('The wolf man');
            expect(snapshot.isProvisional).toBe(true);
        });

        it('falls back to the transcript opening words without a complete summary', async () => {
            const { state } = makeState({
                summary: new EncounterSummary({ encounterId: 'enc-1', text: 'Partial.', isComplete: false }),
                transcription: new Transcription({
                    encounterId: 'enc-1',
                    speechTurns: [new SpeechTurn('turn-0', 0, 1_200, 'Opening words.', 'patient', 0.9)],
                }),
            });

            await state.load('enc-1');

            expect(state.snapshot$.get().summaryParagraphs).toEqual(['Opening words.']);
        });

        it('exposes no paragraph without summary or transcript', async () => {
            const { state } = makeState({ summary: null });

            await state.load('enc-1');

            expect(state.snapshot$.get().summaryParagraphs).toEqual([]);
        });

        it('ignores a suggested subject that is not confirmed', async () => {
            const other = new Patient({
                uuid: 'patient-unconfirmed',
                createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
                displayRank: 1,
                isConfirmed: false,
            });
            const { state } = makeState({
                encounter: makeEncounter({ suggestedPatientId: other.uuid }),
                patients: [PROVISIONAL, other],
            });

            await state.load('enc-1');

            expect(state.snapshot$.get().closestPatientId).toBeNull();
            expect(state.snapshot$.get().closestPatientName).toBeNull();
        });

        it('ignores a suggested subject that is unknown', async () => {
            const { state } = makeState({ encounter: makeEncounter({ suggestedPatientId: 'patient-missing' }) });

            await state.load('enc-1');

            expect(state.snapshot$.get().closestPatientId).toBeNull();
        });

        it('suggests symbolic names right away for a confirmed unnamed first subject', async () => {
            const firstEncounter = makeEncounter({
                patientId: FIRST_SUBJECT.uuid,
                suggestedPatientId: null,
            });
            const { state, suggest } = makeState({
                encounter: firstEncounter,
                patient: FIRST_SUBJECT,
                patients: [FIRST_SUBJECT],
                proposedNames: ['The open door', 'The long winter', 'The wolf man'],
            });

            await state.load('enc-1');

            expect(state.snapshot$.get().isProvisional).toBe(false);
            expect(suggest).toHaveBeenCalledWith('First paragraph.\n\nSecond paragraph.');
            expect(state.proposals.get()).toEqual(['The open door', 'The long winter', 'The wolf man']);
        });

        it('keeps the proposals empty when the suggester fails during load', async () => {
            const firstEncounter = makeEncounter({ patientId: FIRST_SUBJECT.uuid, suggestedPatientId: null });
            const { state } = makeState({
                encounter: firstEncounter,
                patient: FIRST_SUBJECT,
                patients: [FIRST_SUBJECT],
                suggestionFailure: true,
            });

            await state.load('enc-1');

            expect(state.proposals.get()).toEqual([]);
            expect(state.snapshot$.get().isSettled).toBe(false);
        });
    });

    describe('association', () => {
        it('reassigns the encounter to the closest subject and replaces the screen with its sheet', async () => {
            const { state, appRouter, encounterRepository } = makeState();
            await state.load('enc-1');

            await state.assignToClosest();

            expect(encounterRepository.reassignPatientAndPruneProvisional).toHaveBeenCalledWith('enc-1', CONFIRMED.uuid);
            expect(appRouter.replace).toHaveBeenCalledWith(`/main/patient/${CONFIRMED.uuid}`);
        });

        it('does nothing without a closest subject', async () => {
            const { state, appRouter, encounterRepository } = makeState({
                encounter: makeEncounter({ suggestedPatientId: null }),
            });
            await state.load('enc-1');

            await state.assignToClosest();

            expect(encounterRepository.reassignPatientAndPruneProvisional).not.toHaveBeenCalled();
            expect(appRouter.replace).not.toHaveBeenCalled();
        });

        it('reassigns to a chosen subject and closes the selector', async () => {
            const { state, appRouter, encounterRepository } = makeState();
            await state.load('enc-1');
            await state.openSelector();
            state.setQuery('subject');

            await state.assignToPatient('patient-other');

            expect(encounterRepository.reassignPatientAndPruneProvisional).toHaveBeenCalledWith('enc-1', 'patient-other');
            expect(appRouter.replace).toHaveBeenCalledWith('/main/patient/patient-other');
            expect(state.isSelectorOpen.get()).toBe(false);
            expect(state.query.get()).toBe('');
        });

        it('exposes the association error without navigating when the reassignment fails', async () => {
            const { state, appRouter, encounterRepository } = makeState();
            await state.load('enc-1');
            encounterRepository.reassignPatientAndPruneProvisional.mockRejectedValue(new Error('write failed'));

            await state.assignToPatient('patient-other');

            expect(state.error.get()).toBe(localization.getLL().voiceIdentification.associateFailed());
            expect(appRouter.replace).not.toHaveBeenCalled();
            expect(state.isBusy.get()).toBe(false);
        });

        it('does nothing before the encounter is loaded', async () => {
            const { state, appRouter, encounterRepository } = makeState();

            await state.assignToPatient('patient-other');

            expect(encounterRepository.reassignPatientAndPruneProvisional).not.toHaveBeenCalled();
            expect(appRouter.replace).not.toHaveBeenCalled();
        });
    });

    describe('selector', () => {
        it('opens the selector over confirmed subjects for a provisional voice', async () => {
            const { state, patientListState } = makeState();
            await state.load('enc-1');

            await state.openSelector();

            expect(state.isSelectorOpen.get()).toBe(true);
            expect(patientListState.load).toHaveBeenCalledTimes(1);
        });

        it('keeps the selector closed for a confirmed unnamed first subject', async () => {
            const { state, patientListState } = makeState({
                encounter: makeEncounter({ patientId: FIRST_SUBJECT.uuid, suggestedPatientId: null }),
                patient: FIRST_SUBJECT,
                patients: [FIRST_SUBJECT],
            });
            await state.load('enc-1');

            await state.openSelector();

            expect(state.isSelectorOpen.get()).toBe(false);
            expect(patientListState.load).not.toHaveBeenCalled();
        });

        it('lists the confirmed subjects except the current one, filtered by the query', async () => {
            const { state } = assignableState();
            await state.load('enc-1');

            expect(state.getAssignablePatients().map((patient) => patient.id)).toEqual([
                'patient-confirmed',
                'patient-other',
            ]);

            state.setQuery('  WOLF  ');

            expect(state.getAssignablePatients().map((patient) => patient.id)).toEqual(['patient-confirmed']);
        });
    });

    describe('naming zone', () => {
        it('confirms a provisional subject once, then asks for names', async () => {
            const { state, encounterRepository, suggest } = makeState();
            await state.load('enc-1');

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).toHaveBeenCalledWith('enc-1');
            expect(state.isNameZoneOpen.get()).toBe(true);
            expect(suggest).toHaveBeenCalledTimes(1);
            expect(state.proposals.get()).toHaveLength(3);
        });

        it('never confirms twice when the zone is opened again', async () => {
            const { state, encounterRepository } = makeState();
            await state.load('enc-1');
            await state.openNameZone();

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).toHaveBeenCalledTimes(1);
        });

        it('skips the confirmation for a confirmed unnamed first subject', async () => {
            const { state, encounterRepository, suggest } = makeState({
                encounter: makeEncounter({ patientId: FIRST_SUBJECT.uuid, suggestedPatientId: null }),
                patient: FIRST_SUBJECT,
                patients: [FIRST_SUBJECT],
            });
            await state.load('enc-1');
            suggest.mockClear();

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
            expect(state.isNameZoneOpen.get()).toBe(true);
            expect(suggest).toHaveBeenCalledTimes(1);
        });

        it('keeps the zone closed and surfaces the error when the confirmation fails', async () => {
            const { state, encounterRepository } = makeState();
            await state.load('enc-1');
            encounterRepository.confirmProvisionalPatient.mockRejectedValue(new Error('write failed'));

            await state.openNameZone();

            expect(state.isNameZoneOpen.get()).toBe(false);
            expect(state.error.get()).toBe(localization.getLL().voiceIdentification.confirmFailed());
            expect(state.isBusy.get()).toBe(false);
        });

        it('ignores the request while the snapshot is still loading', async () => {
            const { state, encounterRepository } = makeState();

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
            expect(state.isNameZoneOpen.get()).toBe(false);
        });

        it('ignores the request on a settled snapshot', async () => {
            const { state, encounterRepository } = makeState({ encounter: null });
            await state.load('enc-missing');

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
            expect(state.isNameZoneOpen.get()).toBe(false);
        });

        it('requests no name without a summary', async () => {
            const { state, suggest } = makeState({ summary: null });
            await state.load('enc-1');

            await state.suggestNames();

            expect(suggest).not.toHaveBeenCalled();
            expect(state.proposals.get()).toEqual([]);
        });

        it('keeps the proposals empty when a regeneration fails', async () => {
            const { state, suggest } = makeState();
            await state.load('enc-1');
            suggest.mockRejectedValue(new Error('runner exploded'));

            await state.suggestNames();

            expect(state.proposals.get()).toEqual([]);
            expect(state.isGenerating.get()).toBe(false);
        });

        it('clears the selection on a regeneration', async () => {
            const { state } = makeState();
            await state.load('enc-1');
            await state.openNameZone();
            state.selectProposal('The open door');

            await state.suggestNames();

            expect(state.selectedProposal.get()).toBeNull();
        });

        it('selects a proposal without writing anything', async () => {
            const { state, patientRepository } = makeState();
            await state.load('enc-1');

            state.selectProposal('The open door');

            expect(state.selectedProposal.get()).toBe('The open door');
            expect(state.getChosenNameOf()).toBe('The open door');
            expect(patientRepository.setMemorableLabel).not.toHaveBeenCalled();
        });

        it('keeps the free name first and clears the selected proposal', async () => {
            const { state } = makeState();
            await state.load('enc-1');
            state.selectProposal('The open door');

            state.setFreeName('  The quiet shore  ');

            expect(state.selectedProposal.get()).toBeNull();
            expect(state.getChosenNameOf()).toBe('The quiet shore');
        });

        it('refuses a chosen name longer than the limit', async () => {
            const { state } = makeState();
            await state.load('enc-1');

            state.setFreeName('a'.repeat(Patient.MEMORABLE_LABEL_MAX_LENGTH + 1));

            expect(state.getChosenNameOf()).toBeNull();
        });

        it('has no chosen name while nothing is selected or typed', async () => {
            const { state } = makeState();
            await state.load('enc-1');

            expect(state.getChosenNameOf()).toBeNull();
        });

        it('persists the chosen name on explicit use, then goes back', async () => {
            const { state, patientRepository, appRouter } = makeState();
            await state.load('enc-1');
            state.selectProposal('The open door');

            await state.useName();

            expect(patientRepository.setMemorableLabel).toHaveBeenCalledWith(PROVISIONAL.uuid, 'The open door');
            expect(appRouter.back).toHaveBeenCalledTimes(1);
        });

        it('writes nothing without a chosen name', async () => {
            const { state, patientRepository, appRouter } = makeState();
            await state.load('enc-1');

            await state.useName();

            expect(patientRepository.setMemorableLabel).not.toHaveBeenCalled();
            expect(appRouter.back).not.toHaveBeenCalled();
        });

        it('surfaces the save error without going back when the write fails', async () => {
            const { state, patientRepository, appRouter } = makeState();
            await state.load('enc-1');
            state.setFreeName('The quiet shore');
            patientRepository.setMemorableLabel.mockRejectedValue(new Error('write failed'));

            await state.useName();

            expect(state.error.get()).toBe(localization.getLL().voiceIdentification.saveFailed());
            expect(appRouter.back).not.toHaveBeenCalled();
            expect(state.isBusy.get()).toBe(false);
        });

        it('keeps the numbered pseudonym by going back without writing', async () => {
            const { state, patientRepository, appRouter } = makeState();
            await state.load('enc-1');

            state.keepPseudonym();

            expect(appRouter.back).toHaveBeenCalledTimes(1);
            expect(patientRepository.setMemorableLabel).not.toHaveBeenCalled();
        });
    });

    describe('dispose', () => {
        it('resets every observable and the loaded encounter', async () => {
            const { state, encounterRepository } = makeState();
            await state.load('enc-1');
            await state.openNameZone();
            state.selectProposal('The open door');
            state.setFreeName('The quiet shore');
            state.setQuery('subject');
            state.isSelectorOpen.set(true);
            state.error.set('boom');

            state.dispose();

            expect(state.isSelectorOpen.get()).toBe(false);
            expect(state.query.get()).toBe('');
            expect(state.isNameZoneOpen.get()).toBe(false);
            expect(state.proposals.get()).toEqual([]);
            expect(state.isGenerating.get()).toBe(false);
            expect(state.selectedProposal.get()).toBeNull();
            expect(state.freeName.get()).toBe('');
            expect(state.isBusy.get()).toBe(false);
            expect(state.error.get()).toBeNull();

            encounterRepository.confirmProvisionalPatient.mockClear();
            await state.useName();
            expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
        });
    });
});
