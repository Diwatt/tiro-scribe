jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { NamedPatient } from '@/Entity/Value/NamedPatient';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import { EncounterProgress, EncounterProgressInput, EncounterReadiness } from '@/Pipeline';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { EncounterPreviewFormatter } from '@/ViewModel/Encounter/List/EncounterPreviewFormatter';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { ModelInstallStatus } from '@/ViewModel/Model/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/Model/Value/ModelInstallSummary';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { AnalysisStageBuilder } from '@/ViewModel/Queue/AnalysisStageBuilder';
import { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { HomePresenter } from '@/ViewModel/Home/HomePresenter';
import { HomePatientCardKind } from '@/ViewModel/Home/Value/HomePatientCardKind';
import { LoadedHome } from '@/ViewModel/Home/Value/LoadedHome';
import { LoadedHomePatientCard } from '@/ViewModel/Home/Value/LoadedHomePatientCard';

dayjs.extend(utc);

const localization = new Localization();
const settingsFormatter = new SettingsFormatter(localization);
const homeFormatter = new HomeFormatter(localization, settingsFormatter);
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const previewFormatter = new EncounterPreviewFormatter(localization, patientFormatter);
const queueFormatter = new QueueFormatter(localization, headingFormatter, new AnalysisStageBuilder(localization));
const presenter = new HomePresenter(homeFormatter, queueFormatter, previewFormatter, patientFormatter, headingFormatter);

const NOW_MS = dayjs.utc('2026-11-04T10:30:00Z').valueOf();
const ENCOUNTER = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-1',
    createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
    totalDuration: 3_120_000,
});

const makeItem = (step: StepKey, cursorUnit: CursorUnit, status = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ encounterId: 'enc-1', step, cursorUnit, processingOffset: 0, status });

const queuedOf = (runningStep: StepKey | null): QueuedEncounterProgress => {
    const items = [
        makeItem(StepKey.Vad, CursorUnit.Ms, QueueItemStatus.Completed),
        makeItem(StepKey.Asr, CursorUnit.SegmentIndex),
        makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex),
    ];

    return new QueuedEncounterProgress(
        ENCOUNTER,
        EncounterProgress.fromQueueItems(items, new EncounterProgressInput(3_120_000, 4)),
        runningStep,
        EncounterReadiness.fromQueueItems(items),
    );
};

const readingsOf = (options: {
    queueContent?: QueueContent;
    isCharging?: boolean;
    availableDiskBytes?: number | null;
    installed?: boolean;
    card?: LoadedHomePatientCard | null;
} = {}): LoadedHome =>
    new LoadedHome(
        NOW_MS,
        [],
        options.card ?? null,
        options.queueContent ?? QueueContent.EMPTY,
        options.isCharging ?? false,
        options.availableDiskBytes ?? null,
        new ModelInstallSummary(
            options.installed === false ? ModelInstallStatus.NotInstalled : ModelInstallStatus.Ready,
            1_000,
            1_000,
        ),
    );

describe('HomePresenter', () => {
    it('reads an idle home with the date label and no running queue', () => {
        const view = presenter.getView(readingsOf());

        expect(view.dateLabel).toBe(homeFormatter.getDateLabel(NOW_MS));
        expect(view.recent).toEqual([]);
        expect(view.patientCard).toBeNull();
        expect(view.runningPercent).toBeNull();
        expect(view.runningTitle).toBeNull();
        expect(view.runningDetail).toBeNull();
        expect(view.nbWaitingEncounters).toBe(0);
        expect(view.isCharging).toBe(false);
        expect(view.installPanel).toBeNull();
    });

    it('reads the running encounter title, detail and percent', () => {
        const running = queuedOf(StepKey.Asr);
        const view = presenter.getView(readingsOf({ queueContent: new QueueContent(running, []) }));

        expect(view.runningPercent).toBe(running.progress.getPercent());
        expect(view.runningDetail).toBe(queueFormatter.getRunningDetail(running));
        expect(view.runningTitle).toBe(queueFormatter.getRunningTitle(new QueueContent(running, []), false));
    });

    it('counts the waiting encounters and reports the charging state', () => {
        const waiting = queuedOf(null);
        const view = presenter.getView(
            readingsOf({ queueContent: new QueueContent(null, [waiting, waiting]), isCharging: true }),
        );

        expect(view.nbWaitingEncounters).toBe(2);
        expect(view.isCharging).toBe(true);
    });

    it('appends the free disk space to the record hero when the device answers', () => {
        const view = presenter.getView(readingsOf({ availableDiskBytes: 43 * 1024 ** 3 }));

        expect(view.recordHero.detail).toContain(homeFormatter.getFreeSpace(43 * 1024 ** 3));
    });

    it('leaves the free disk space out when the device gives no answer', () => {
        const view = presenter.getView(readingsOf({ availableDiskBytes: null }));

        expect(view.recordHero.detail).not.toContain('GB free');
    });

    it('shows the install panel and the blocked hero while the models miss', () => {
        const view = presenter.getView(readingsOf({ installed: false }));

        expect(view.installPanel).not.toBeNull();
        expect(view.recordHero.isLocked).toBe(true);
    });

    it('words the subject card of a provisional voice with its date and closest subject', () => {
        const card = new LoadedHomePatientCard(
            HomePatientCardKind.NewVoice,
            ENCOUNTER,
            'The first line.',
            new NamedPatient('patient-closest', 'The wolf man'),
        );

        const view = presenter.getView(readingsOf({ card }));

        expect(view.patientCard?.kind).toBe(HomePatientCardKind.NewVoice);
        expect(view.patientCard?.encounterId).toBe('enc-1');
        expect(view.patientCard?.dateLabel).toBe(
            `${previewFormatter.getPreviewDate(ENCOUNTER.getCreatedAt())} · 52 min`,
        );
        expect(view.patientCard?.excerpt).toBe('The first line.');
        expect(view.patientCard?.closestPatientName).toBe('The wolf man');
    });

    it('leaves the closest subject name empty when none is suggested', () => {
        const card = new LoadedHomePatientCard(
            HomePatientCardKind.FirstName,
            ENCOUNTER,
            'The opening line.',
            null,
        );

        const view = presenter.getView(readingsOf({ card }));

        expect(view.patientCard?.kind).toBe(HomePatientCardKind.FirstName);
        expect(view.patientCard?.closestPatientName).toBeNull();
    });
});
