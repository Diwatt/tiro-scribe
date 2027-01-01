jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { Encounter, EncounterPatient, NamedPatient, NumberedPatient, Patient } from '@/Entity';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';
import { LoadedPatientIdentification } from '@/ViewModel/PatientIdentification/Value/LoadedPatientIdentification';
import { PatientIdentificationLoader } from '@/ViewModel/PatientIdentification/PatientIdentificationLoader';
import { PatientIdentificationPresenter } from '@/ViewModel/PatientIdentification/PatientIdentificationPresenter';
import { PatientIdentificationState } from '@/ViewModel/PatientIdentification/PatientIdentificationState';
import { RepositoryCollection } from '@/ViewModel/PatientIdentification/Value/RepositoryCollection';

dayjs.extend(utc);

const localization = new Localization();
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const presenter = new PatientIdentificationPresenter(localization, headingFormatter, patientFormatter);

const CONFIRMED_UUID = 'patient-confirmed';
const PROVISIONAL_UUID = 'patient-provisional';
const ENCOUNTER = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-1',
    patientId: PROVISIONAL_UUID,
    createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
    totalDuration: 1_800_000,
    suggestedPatientId: CONFIRMED_UUID,
});

const SUMMARY_PATIENT_SUMMARIES = [
    new PatientPreviewView(CONFIRMED_UUID, 'The wolf man', 'M', '', '2 encounters', PatientStatus.None, ''),
    new PatientPreviewView(PROVISIONAL_UUID, 'Subject 2', '2', '', '1 encounter', PatientStatus.NewVoice, 'New voice'),
    new PatientPreviewView('patient-other', 'Subject 3', '3', '', '1 encounter', PatientStatus.None, ''),
];

interface StateOptions {
    loaded?: LoadedPatientIdentification | null;
    proposedNames?: readonly string[];
}

const loadedOf = (options: {
    isProvisional?: boolean;
    closest?: EncounterPatient | null;
    summaryParagraphs?: readonly string[];
    pseudonymProposals?: readonly string[];
    patientUuid?: string;
} = {}): LoadedPatientIdentification =>
    new LoadedPatientIdentification(
        ENCOUNTER,
        options.patientUuid ?? PROVISIONAL_UUID,
        new NumberedPatient(options.patientUuid ?? PROVISIONAL_UUID, 2),
        options.isProvisional ?? true,
        options.summaryParagraphs ?? ['First paragraph.', 'Second paragraph.'],
        options.pseudonymProposals ?? ['The open door', 'The long winter', 'The quiet shore'],
        options.closest === undefined ? new NamedPatient(CONFIRMED_UUID, 'The wolf man') : options.closest,
    );

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeState = (options: StateOptions = {}) => {
    const logger = makeLogger();
    const appRouter = { back: jest.fn(), replace: jest.fn() };
    const encounterRepository = {
        confirmProvisionalPatient: jest.fn(async () => {}),
        reassignPatientAndPruneProvisional: jest.fn(async () => {}),
    };
    const patientRepository = { setMemorableLabel: jest.fn(async () => {}) };
    const patientListState = {
        load: jest.fn(async () => {}),
        patients$: { get: (): readonly PatientPreviewView[] => SUMMARY_PATIENT_SUMMARIES },
    };
    const suggest = jest.fn(
        async (_summary: string, _languageTag: string, _signal?: AbortSignal): Promise<readonly string[]> =>
            options.proposedNames ?? ['The open door', 'The long winter', 'The wolf man'],
    );
    const loaded = 'loaded' in options ? options.loaded : loadedOf();
    const loader = { load: jest.fn().mockResolvedValue(loaded ?? null) };
    const state = new PatientIdentificationState(
        logger,
        appRouter as unknown as AppRouter,
        new RepositoryCollection(
            encounterRepository as unknown as EncounterRepository,
            patientRepository as unknown as PatientRepository,
        ),
        patientListState as unknown as PatientListState,
        { suggest } as never,
        loader as unknown as PatientIdentificationLoader,
        presenter,
    );

    return { state, logger, appRouter, encounterRepository, patientRepository, patientListState, suggest, loader };
};

const viewOf = (state: PatientIdentificationState) => {
    const load = state.view$.get();
    if (load.verdict !== ScreenLoadVerdict.Ready) {
        throw new Error('The voice identification is not ready');
    }

    return load.view;
};

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('PatientIdentificationState', () => {
    describe('load', () => {
        it('replaces the screen with home when no identification is needed', async () => {
            const { state, appRouter } = makeState({ loaded: null });

            await state.load('enc-1');

            expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.HOME);
            expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Loading);
        });

        it('publishes the ready view with the recap, the pseudonym and the closest subject', async () => {
            const { state, loader } = makeState();

            await state.load('enc-1');

            const view = viewOf(state);
            expect(view.encounterTitle).toBe(headingFormatter.getTitle(ENCOUNTER.getCreatedAt()));
            expect(view.durationLabel).toBe(headingFormatter.getDuration(1_800_000));
            expect(view.summaryParagraphs).toEqual(['First paragraph.', 'Second paragraph.']);
            expect(view.pseudonym).toBe(patientFormatter.getPseudonym(2));
            expect(view.closestPatientName).toBe('The wolf man');
            expect(view.isProvisional).toBe(true);
            expect(loader.load).toHaveBeenCalledWith('enc-1');
        });

        it('logs the failure and publishes the translated failure message', async () => {
            const { state, logger, loader } = makeState();
            loader.load.mockRejectedValueOnce(new Error('database locked'));

            await state.load('enc-1');

            const load = state.view$.get();
            expect(load.verdict).toBe(ScreenLoadVerdict.Failed);
            if (load.verdict === ScreenLoadVerdict.Failed) {
                expect(load.message).toBe(localization.getLL().patientIdentification.loadFailed());
            }
            expect(logger.error).toHaveBeenCalledWith('[PatientIdentificationState] load failed', {
                encounterUuid: 'enc-1',
                message: 'database locked',
            });
        });

        it('exposes the summary-time proposals for a confirmed unnamed first subject without calling the model', async () => {
            const { state, suggest } = makeState({
                loaded: loadedOf({
                    isProvisional: false,
                    patientUuid: 'patient-first',
                    closest: null,
                    pseudonymProposals: ['The open door', 'The long winter', 'The wolf man'],
                }),
            });

            await state.load('enc-1');

            expect(viewOf(state).isProvisional).toBe(false);
            expect(suggest).not.toHaveBeenCalled();
            expect(state.proposals$.get()).toEqual(['The open door', 'The long winter', 'The wolf man']);
        });

        it('generates the proposals on load for a confirmed unnamed subject without persisted ones', async () => {
            const { state, suggest } = makeState({
                loaded: loadedOf({ isProvisional: false, patientUuid: 'patient-first', closest: null, pseudonymProposals: [] }),
            });

            await state.load('enc-1');
            await tick();

            expect(suggest).toHaveBeenCalledWith('First paragraph.\n\nSecond paragraph.', 'fr', expect.any(AbortSignal));
            expect(state.proposals$.get()).toEqual(['The open door', 'The long winter', 'The wolf man']);
            expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Ready);
        });

        it('retries the last encounter', async () => {
            const { state, loader } = makeState();
            await state.load('enc-1');
            loader.load.mockClear();

            await state.retry();

            expect(loader.load).toHaveBeenCalledWith('enc-1');
        });

        it('does nothing when retrying before any load', async () => {
            const { state, loader } = makeState();

            await state.retry();

            expect(loader.load).not.toHaveBeenCalled();
        });
    });

    describe('getClosestPatient', () => {
        it('reads the row of the closest subject once loaded', async () => {
            const { state } = makeState();
            await state.load('enc-1');

            expect(state.getClosestPatient()?.id).toBe(CONFIRMED_UUID);
        });

        it('has none before the load and without a candidate', async () => {
            const { state } = makeState({ loaded: loadedOf({ closest: null }) });

            expect(state.getClosestPatient()).toBeNull();

            await state.load('enc-1');

            expect(state.getClosestPatient()).toBeNull();
        });
    });

    describe('association', () => {
        it('reassigns the encounter to the closest subject and replaces the screen with its sheet', async () => {
            const { state, appRouter, encounterRepository } = makeState();
            await state.load('enc-1');

            await state.assignToClosest();

            expect(encounterRepository.reassignPatientAndPruneProvisional).toHaveBeenCalledWith(
                'enc-1',
                CONFIRMED_UUID,
            );
            expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.PATIENT, { patientUuid: CONFIRMED_UUID });
        });

        it('does nothing without a closest subject', async () => {
            const { state, appRouter, encounterRepository } = makeState({
                loaded: loadedOf({ closest: null }),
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

            expect(encounterRepository.reassignPatientAndPruneProvisional).toHaveBeenCalledWith(
                'enc-1',
                'patient-other',
            );
            expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.PATIENT, { patientUuid: 'patient-other' });
            expect(state.isSelectorOpen$.get()).toBe(false);
            expect(state.query$.get()).toBe('');
        });

        it('exposes the association error without navigating when the reassignment fails', async () => {
            const { state, appRouter, encounterRepository } = makeState();
            await state.load('enc-1');
            encounterRepository.reassignPatientAndPruneProvisional.mockRejectedValue(new Error('write failed'));

            await state.assignToPatient('patient-other');

            expect(state.error$.get()).toBe(localization.getLL().patientIdentification.associateFailed());
            expect(appRouter.replace).not.toHaveBeenCalled();
            expect(state.isBusy$.get()).toBe(false);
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

            expect(state.isSelectorOpen$.get()).toBe(true);
            expect(patientListState.load).toHaveBeenCalledTimes(1);
        });

        it('keeps the selector closed for a confirmed unnamed first subject', async () => {
            const { state, patientListState } = makeState({
                loaded: loadedOf({ isProvisional: false, patientUuid: 'patient-first', closest: null }),
            });
            await state.load('enc-1');

            await state.openSelector();

            expect(state.isSelectorOpen$.get()).toBe(false);
            expect(patientListState.load).not.toHaveBeenCalled();
        });

        it('lists the confirmed subjects except the current one, filtered by the query', async () => {
            const { state } = makeState();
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
        it('confirms a provisional subject once, then exposes the summary-time names without loading the model', async () => {
            const { state, encounterRepository, suggest } = makeState();
            await state.load('enc-1');

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).toHaveBeenCalledWith('enc-1');
            expect(state.isNameZoneOpen$.get()).toBe(true);
            expect(suggest).not.toHaveBeenCalled();
            expect(state.proposals$.get()).toEqual(['The open door', 'The long winter', 'The quiet shore']);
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
                loaded: loadedOf({ isProvisional: false, patientUuid: 'patient-first', closest: null }),
            });
            await state.load('enc-1');

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
            expect(state.isNameZoneOpen$.get()).toBe(true);
            expect(suggest).not.toHaveBeenCalled();
            expect(state.proposals$.get()).toHaveLength(3);
        });

        it('keeps the zone closed and surfaces the error when the confirmation fails', async () => {
            const { state, encounterRepository } = makeState();
            await state.load('enc-1');
            encounterRepository.confirmProvisionalPatient.mockRejectedValue(new Error('write failed'));

            await state.openNameZone();

            expect(state.isNameZoneOpen$.get()).toBe(false);
            expect(state.error$.get()).toBe(localization.getLL().patientIdentification.confirmFailed());
            expect(state.isBusy$.get()).toBe(false);
        });

        it('ignores the request while nothing is loaded yet', async () => {
            const { state, encounterRepository } = makeState();

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
            expect(state.isNameZoneOpen$.get()).toBe(false);
        });

        it('ignores the request on a settled identification', async () => {
            const { state, encounterRepository } = makeState({ loaded: null });
            await state.load('enc-1');

            await state.openNameZone();

            expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
            expect(state.isNameZoneOpen$.get()).toBe(false);
        });

        it('requests no name without a summary', async () => {
            const { state, suggest } = makeState({ loaded: loadedOf({ summaryParagraphs: [] }) });
            await state.load('enc-1');

            await state.suggestNames();

            expect(suggest).not.toHaveBeenCalled();
            expect(state.proposals$.get()).toEqual([]);
        });

        it('generates the names when the naming zone opens without persisted proposals', async () => {
            const { state, suggest } = makeState({ loaded: loadedOf({ pseudonymProposals: [] }) });
            await state.load('enc-1');

            await state.openNameZone();

            expect(suggest).toHaveBeenCalledTimes(1);
            expect(state.proposals$.get()).toEqual(['The open door', 'The long winter', 'The wolf man']);
            expect(state.isGenerating$.get()).toBe(false);
        });

        it('requests no name on the naming zone without a summary either', async () => {
            const { state, suggest } = makeState({ loaded: loadedOf({ pseudonymProposals: [], summaryParagraphs: [] }) });
            await state.load('enc-1');

            await state.openNameZone();

            expect(suggest).not.toHaveBeenCalled();
            expect(state.proposals$.get()).toEqual([]);
            expect(state.isNameZoneOpen$.get()).toBe(true);
        });

        it('ignores a regeneration while one is already running', async () => {
            const { state, suggest } = makeState();
            await state.load('enc-1');
            let resolveSuggest: (names: readonly string[]) => void = () => {};
            suggest.mockImplementationOnce(
                () =>
                    new Promise<readonly string[]>((resolve) => {
                        resolveSuggest = resolve;
                    }),
            );

            const first = state.suggestNames();
            await state.suggestNames();
            resolveSuggest(['The quiet shore']);
            await first;

            expect(suggest).toHaveBeenCalledTimes(1);
            expect(state.proposals$.get()).toEqual(['The quiet shore']);
        });

        it('drops a suggestion that resolves after the screen was disposed', async () => {
            const { state, suggest } = makeState();
            await state.load('enc-1');
            let resolveSuggest: (names: readonly string[]) => void = () => {};
            suggest.mockImplementationOnce(
                () =>
                    new Promise<readonly string[]>((resolve) => {
                        resolveSuggest = resolve;
                    }),
            );

            const suggestion = state.suggestNames();
            state.dispose();
            resolveSuggest(['The quiet shore']);
            await suggestion;

            expect(state.proposals$.get()).toEqual([]);
            expect(state.isGenerating$.get()).toBe(false);
        });

        it('aborts the suggestion in flight when the screen is disposed', async () => {
            const { state, suggest } = makeState();
            await state.load('enc-1');
            const abortedSignals: (AbortSignal | undefined)[] = [];
            let resolveSuggest: (names: readonly string[]) => void = () => {};
            suggest.mockImplementationOnce((_summary, _languageTag, signal) => {
                abortedSignals.push(signal);

                return new Promise<readonly string[]>((resolve) => {
                    resolveSuggest = resolve;
                });
            });

            const suggestion = state.suggestNames();
            state.dispose();

            expect(abortedSignals[0]?.aborted).toBe(true);
            expect(state.isGenerating$.get()).toBe(false);
            resolveSuggest(['The quiet shore']);
            await suggestion;
            expect(state.proposals$.get()).toEqual([]);
        });

        it('aborts the suggestion in flight as soon as a free name is typed', async () => {
            const { state, suggest } = makeState();
            await state.load('enc-1');
            const abortedSignals: (AbortSignal | undefined)[] = [];
            let resolveSuggest: (names: readonly string[]) => void = () => {};
            suggest.mockImplementationOnce((_summary, _languageTag, signal) => {
                abortedSignals.push(signal);

                return new Promise<readonly string[]>((resolve) => {
                    resolveSuggest = resolve;
                });
            });
            const suggestion = state.suggestNames();

            state.setFreeName('The quiet shore');

            expect(abortedSignals[0]?.aborted).toBe(true);
            expect(state.isGenerating$.get()).toBe(false);
            expect(state.freeName$.get()).toBe('The quiet shore');
            resolveSuggest(['The quiet shore']);
            await suggestion;
            expect(state.proposals$.get()).toEqual(['The open door', 'The long winter', 'The quiet shore']);
        });

        it('keeps the suggestion running while the free field holds no name', async () => {
            const { state, suggest } = makeState();
            await state.load('enc-1');
            const signals: (AbortSignal | undefined)[] = [];
            let resolveSuggest: (names: readonly string[]) => void = () => {};
            suggest.mockImplementationOnce((_summary, _languageTag, signal) => {
                signals.push(signal);

                return new Promise<readonly string[]>((resolve) => {
                    resolveSuggest = resolve;
                });
            });
            const suggestion = state.suggestNames();

            state.setFreeName('   ');

            expect(signals[0]?.aborted).toBe(false);
            expect(state.isGenerating$.get()).toBe(true);
            resolveSuggest(['The open door']);
            await suggestion;
            expect(state.proposals$.get()).toEqual(['The open door']);
        });

        it('replaces the proposals with the regenerated names', async () => {
            const { state, suggest } = makeState({
                proposedNames: ['The quiet shore', 'The open door', 'The long winter'],
            });
            await state.load('enc-1');

            await state.suggestNames();

            expect(suggest).toHaveBeenCalledWith('First paragraph.\n\nSecond paragraph.', 'fr', expect.any(AbortSignal));
            expect(state.proposals$.get()).toEqual(['The quiet shore', 'The open door', 'The long winter']);
        });

        it('keeps the proposals empty when a regeneration fails', async () => {
            const { state, suggest } = makeState();
            await state.load('enc-1');
            suggest.mockRejectedValue(new Error('runner exploded'));

            await state.suggestNames();

            expect(state.proposals$.get()).toEqual([]);
            expect(state.isGenerating$.get()).toBe(false);
        });

        it('clears the selection on a regeneration', async () => {
            const { state } = makeState();
            await state.load('enc-1');
            await state.openNameZone();
            state.selectProposal('The open door');

            await state.suggestNames();

            expect(state.selectedProposal$.get()).toBeNull();
        });

        it('selects a proposal without writing anything', async () => {
            const { state, patientRepository } = makeState();
            await state.load('enc-1');

            state.selectProposal('The open door');

            expect(state.selectedProposal$.get()).toBe('The open door');
            expect(state.getChosenName()).toBe('The open door');
            expect(patientRepository.setMemorableLabel).not.toHaveBeenCalled();
        });

        it('keeps the free name first and clears the selected proposal', async () => {
            const { state } = makeState();
            await state.load('enc-1');
            state.selectProposal('The open door');

            state.setFreeName('  The quiet shore  ');

            expect(state.selectedProposal$.get()).toBeNull();
            expect(state.getChosenName()).toBe('The quiet shore');
        });

        it('refuses a chosen name longer than the limit', async () => {
            const { state } = makeState();
            await state.load('enc-1');

            state.setFreeName('a'.repeat(Patient.MEMORABLE_LABEL_MAX_LENGTH + 1));

            expect(state.getChosenName()).toBeNull();
        });

        it('has no chosen name while nothing is selected or typed', async () => {
            const { state } = makeState();
            await state.load('enc-1');

            expect(state.getChosenName()).toBeNull();
        });

        it('persists the chosen name on explicit use, then goes back', async () => {
            const { state, patientRepository, appRouter } = makeState();
            await state.load('enc-1');
            state.selectProposal('The open door');

            await state.saveName();

            expect(patientRepository.setMemorableLabel).toHaveBeenCalledWith(PROVISIONAL_UUID, 'The open door');
            expect(appRouter.back).toHaveBeenCalledTimes(1);
        });

        it('writes nothing without a chosen name', async () => {
            const { state, patientRepository, appRouter } = makeState();
            await state.load('enc-1');

            await state.saveName();

            expect(patientRepository.setMemorableLabel).not.toHaveBeenCalled();
            expect(appRouter.back).not.toHaveBeenCalled();
        });

        it('surfaces the save error without going back when the write fails', async () => {
            const { state, patientRepository, appRouter } = makeState();
            await state.load('enc-1');
            state.setFreeName('The quiet shore');
            patientRepository.setMemorableLabel.mockRejectedValue(new Error('write failed'));

            await state.saveName();

            expect(state.error$.get()).toBe(localization.getLL().patientIdentification.saveFailed());
            expect(appRouter.back).not.toHaveBeenCalled();
            expect(state.isBusy$.get()).toBe(false);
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
        it('resets every observable and the loaded identification', async () => {
            const { state, encounterRepository } = makeState();
            await state.load('enc-1');
            await state.openNameZone();
            state.selectProposal('The open door');
            state.setFreeName('The quiet shore');
            state.setQuery('subject');
            state.isSelectorOpen$.set(true);
            state.error$.set('boom');

            state.dispose();

            expect(state.isSelectorOpen$.get()).toBe(false);
            expect(state.query$.get()).toBe('');
            expect(state.isNameZoneOpen$.get()).toBe(false);
            expect(state.proposals$.get()).toEqual([]);
            expect(state.isGenerating$.get()).toBe(false);
            expect(state.selectedProposal$.get()).toBeNull();
            expect(state.freeName$.get()).toBe('');
            expect(state.isBusy$.get()).toBe(false);
            expect(state.error$.get()).toBeNull();

            encounterRepository.confirmProvisionalPatient.mockClear();
            await state.saveName();
            expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
        });

        it('goes back through the router', () => {
            const { state, appRouter } = makeState();

            state.goBack();

            expect(appRouter.back).toHaveBeenCalledTimes(1);
        });
    });
});
