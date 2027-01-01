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
import { NumberedPatient } from '@/Entity/Value/NumberedPatient';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import { EncounterProgress, EncounterProgressInput, EncounterReadiness, PipelineActivityReading } from '@/Pipeline';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { AnalysisStageBuilder } from '@/ViewModel/Queue/AnalysisStageBuilder';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';
import { AnalysisPresenter } from '@/ViewModel/Encounter/Analysis/AnalysisPresenter';
import { AttachedSubject } from '@/ViewModel/Encounter/Analysis/Value/AttachedSubject';
import { LoadedAnalysis } from '@/ViewModel/Encounter/Analysis/Value/LoadedAnalysis';
import { LoadedPatientConfirmation } from '@/ViewModel/Encounter/Analysis/Value/LoadedPatientConfirmation';

dayjs.extend(utc);

const localization = new Localization();
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const presenter = new AnalysisPresenter(
    localization,
    headingFormatter,
    patientFormatter,
    new AnalysisStageBuilder(localization),
);
const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';
const DURATION_MS = 1_680_000;

const makeEncounter = (): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: DURATION_MS,
    });

const makeAnalyzed = (options: {
    items?: QueueItem[];
    subject?: LoadedAnalysis['attachedSubject']['subject'];
    patientConfirmation?: LoadedPatientConfirmation | null;
} = {}): LoadedAnalysis => {
    const items = options.items ?? [];
    return new LoadedAnalysis(
        makeEncounter(),
        items,
        EncounterProgress.fromQueueItems(items, new EncounterProgressInput(DURATION_MS, 4)),
        EncounterReadiness.fromQueueItems(items),
        null,
        new AttachedSubject(options.subject ?? null, options.patientConfirmation ?? null),
        false,
    );
};

const makeItem = (step: StepKey, status: QueueItemStatus): QueueItem =>
    new QueueItem({ encounterId: ENCOUNTER_UUID, step, cursorUnit: CursorUnit.Ms, status });

describe('AnalysisPresenter', () => {
    it('labels the encounter with its date and duration and builds the seven stages', () => {
        const analyzed = makeAnalyzed({ items: [makeItem(StepKey.Vad, QueueItemStatus.Completed)] });
        const view = presenter.getView(analyzed, QueueContent.EMPTY, PipelineActivityReading.initial());

        expect(view.encounterLabel).toBe(
            `${headingFormatter.getTitle(makeEncounter().getCreatedAt())} · ${headingFormatter.getDuration(DURATION_MS)}`,
        );
        expect(view.stages).toHaveLength(7);
        expect(view.status).toBeNull();
        expect(view.patientConfirmation).toBeNull();
        expect(view.isReadable).toBe(false);
    });

    it('reads the encounter readable once the transcript and speakers are whole', () => {
        const readable = makeAnalyzed({
            items: [
                makeItem(StepKey.Asr, QueueItemStatus.Completed),
                makeItem(StepKey.SpeakerAttribution, QueueItemStatus.Completed),
            ],
        });
        const pending = makeAnalyzed({ items: [makeItem(StepKey.Asr, QueueItemStatus.Running)] });

        expect(presenter.getView(readable, QueueContent.EMPTY, PipelineActivityReading.initial()).isReadable).toBe(
            true,
        );
        expect(presenter.getView(pending, QueueContent.EMPTY, PipelineActivityReading.initial()).isReadable).toBe(
            false,
        );
    });

    it('names the recognised subject by its numbered pseudonym on the subject stage', () => {
        const analyzed = makeAnalyzed({
            items: [makeItem(StepKey.Vad, QueueItemStatus.Completed)],
            subject: new NumberedPatient('patient-a', 3),
        });
        const view = presenter.getView(analyzed, QueueContent.EMPTY, PipelineActivityReading.initial());

        expect(view.stages[5].detail).toBe(patientFormatter.getPseudonym(3));
        expect(view.stages[5].state).toBe(AnalysisStageStatus.Done);
    });

    it('names the closest confirmed subject on the confirmation card', () => {
        const analyzed = makeAnalyzed({
            items: [makeItem(StepKey.Vad, QueueItemStatus.Completed)],
            patientConfirmation: new LoadedPatientConfirmation(
                'patient-provisional',
                new NamedPatient('patient-a', 'The wolf man'),
            ),
        });
        const view = presenter.getView(analyzed, QueueContent.EMPTY, PipelineActivityReading.initial());

        expect(view.stages[5].state).toBe(AnalysisStageStatus.Ask);
        expect(view.patientConfirmation?.closestPatientName).toBe('The wolf man');
        expect(view.patientConfirmation?.hasClosestPatient()).toBe(true);
    });

    it('keeps the confirmation card without a closest subject', () => {
        const analyzed = makeAnalyzed({
            items: [makeItem(StepKey.Vad, QueueItemStatus.Completed)],
            patientConfirmation: new LoadedPatientConfirmation('patient-provisional', null),
        });
        const view = presenter.getView(analyzed, QueueContent.EMPTY, PipelineActivityReading.initial());

        expect(view.patientConfirmation?.closestPatientName).toBeNull();
        expect(view.patientConfirmation?.hasClosestPatient()).toBe(false);
    });

    it('returns the translated failure message', () => {
        expect(presenter.getFailureMessage()).toBe(localization.getLL().analysis.loadFailed());
    });
});
