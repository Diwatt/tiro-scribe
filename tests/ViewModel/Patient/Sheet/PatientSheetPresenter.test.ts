jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, EncounterSummary, NumberedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import type { Clock } from '@/Pipeline';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { LoadedPatientEncounter } from '@/ViewModel/Patient/Sheet/Value/LoadedPatientEncounter';
import { LoadedPatientSheet } from '@/ViewModel/Patient/Sheet/Value/LoadedPatientSheet';
import { PatientSheetPresenter } from '@/ViewModel/Patient/Sheet/PatientSheetPresenter';

dayjs.extend(utc);

const localization = new Localization();
const display = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const NOW_MS = dayjs.utc('2026-03-04T10:00:00Z').valueOf();
const presenter = new PatientSheetPresenter(localization, display, { now: () => NOW_MS, sleep: jest.fn() } as unknown as Clock);

const NEWEST = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-new',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-03-01T10:00:00Z'),
});
const OLDEST = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-old',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
});

const loadedOf = (options: {
    encounters?: readonly LoadedPatientEncounter[];
    lastSummary?: EncounterSummary | null;
    memorableLabel?: string | null;
} = {}): LoadedPatientSheet =>
    new LoadedPatientSheet(
        'patient-b',
        new NumberedPatient('patient-b', 2),
        true,
        options.memorableLabel ?? null,
        options.encounters ?? [
            new LoadedPatientEncounter(NEWEST, '', true),
            new LoadedPatientEncounter(OLDEST, 'Opening words', false),
        ],
        options.lastSummary ?? null,
    );

describe('PatientSheetPresenter', () => {
    it('builds the heading, facts and last encounter of the sheet', () => {
        const view = presenter.getView(loadedOf());

        expect(view.identity.patientUuid).toBe('patient-b');
        expect(view.identity.name).toBe(display.getPseudonym(2));
        expect(view.identity.patientInitial).toBe(display.getInitial(view.identity.name));
        expect(view.identity.recognisedLabel).toBe(display.getHistoryLabel([NEWEST, OLDEST], false));
        expect(view.nbEncounters).toBe(2);
        expect(view.facts).toHaveLength(4);
        expect(view.last.id).toBe('enc-new');
        expect(view.last.ago).toBe(display.getAgo(NEWEST.getCreatedAt(), dayjs(NOW_MS)));
        expect(view.last.title).toBe(display.getLastTitle(NEWEST, false));
        expect(view.memorableLabel).toBeNull();
    });

    it('builds the earlier encounter rows with their excerpt', () => {
        const view = presenter.getView(loadedOf());

        expect(view.previous.map((row) => row.id)).toEqual(['enc-old']);
        expect(view.previous[0].excerpt).toBe('Opening words');
        expect(view.previous[0].isReadable).toBe(false);
    });

    it('spells out the years as soon as one encounter is not from the current one', () => {
        const older = new Encounter({
            therapistId: 'therapist-1',
            uuid: 'enc-older',
            patientId: 'patient-b',
            createdAt: dayjs.utc('2025-06-15T10:00:00Z'),
        });
        const view = presenter.getView(
            loadedOf({
                encounters: [new LoadedPatientEncounter(NEWEST, '', true), new LoadedPatientEncounter(older, '', true)],
            }),
        );

        expect(view.last.title).toBe(display.getLastTitle(NEWEST, true));
        expect(view.identity.recognisedLabel).toBe(display.getHistoryLabel([NEWEST, older], true));
    });

    it('puts the complete summary of the last encounter on the sheet', () => {
        const summary = new EncounterSummary({ encounterId: 'enc-new', text: 'Le patient dort mieux.', isComplete: true });

        const view = presenter.getView(loadedOf({ lastSummary: summary }));

        expect(view.last.summary).toBe('Le patient dort mieux.');
    });

    it('leaves the last summary empty while the summary is still being written', () => {
        const summary = new EncounterSummary({ encounterId: 'enc-new', text: 'Partiel', isComplete: false });

        const view = presenter.getView(loadedOf({ lastSummary: summary }));

        expect(view.last.summary).toBe('');
    });

    it('leaves the last encounter blank for a patient without encounters', () => {
        const view = presenter.getView(new LoadedPatientSheet('patient-b', new NumberedPatient('patient-b', 2), true, null, [], null));

        expect(view.hasLastEncounter()).toBe(false);
        expect(view.hasEncounters()).toBe(false);
        expect(view.canName()).toBe(false);
        expect(view.last.ago).toBe('');
        expect(view.last.title).toBe('');
        expect(view.last.summary).toBe('');
        expect(view.previous).toEqual([]);
    });

    it('offers to name an unnamed patient with a last encounter', () => {
        expect(presenter.getView(loadedOf()).canName()).toBe(true);
    });

    it('hides the naming action once the patient has a memorable label', () => {
        expect(presenter.getView(loadedOf({ memorableLabel: 'Sujet Lotus' })).canName()).toBe(false);
    });

    it('returns the translated failure message', () => {
        expect(presenter.getFailureMessage()).toBe(localization.getLL().patientSheet.loadFailed());
    });
});
