import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppConfig } from '@/Core/AppConfig';
import { Encounter, NamedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import { DraftPresenter } from '@/ViewModel/Encounter/Note/DraftPresenter';
import { LoadedDraft } from '@/ViewModel/Encounter/Note/Value/LoadedDraft';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const presenter = new DraftPresenter(
    localization,
    headingFormatter,
    patientFormatter,
    new SampleContent({ isDev: true } as unknown as AppConfig),
);
const ENCOUNTER = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-1',
    createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
});
const LOADED = new LoadedDraft(ENCOUNTER, new NamedPatient('patient-1', 'Lotus'), [], true);

describe('DraftPresenter', () => {
    it('says which encounter the notes belong to', () => {
        expect(presenter.getSubtitle(LOADED)).toBe(`Lotus · ${headingFormatter.getTitle(ENCOUNTER.getCreatedAt())}`);
    });

    it('says the notes are not saved while the store keeps them in memory', () => {
        const view = presenter.getView(LOADED, false);

        expect(view.savedLabel).toBe(LL.encounterNote.notSaved());
        expect(view.footnote).toBe(LL.encounterNote.footnoteSample());
        expect(view.isSample).toBe(true);
    });

    it('says the notes are saved once the store persists them', () => {
        const view = presenter.getView(LOADED, true);

        expect(view.savedLabel).toBe(LL.encounterNote.saved());
        expect(view.footnote).toBe(LL.encounterNote.footnote());
        expect(view.isSample).toBe(false);
    });

    it('returns the translated failure message', () => {
        expect(presenter.getFailureMessage()).toBe(LL.encounterScreen.loadFailed());
    });

    it('drops the sample flag in a release build', () => {
        const release = new DraftPresenter(
            localization,
            headingFormatter,
            patientFormatter,
            new SampleContent({ isDev: false } as unknown as AppConfig),
        );

        expect(release.getView(LOADED, false).isSample).toBe(false);
    });
});
