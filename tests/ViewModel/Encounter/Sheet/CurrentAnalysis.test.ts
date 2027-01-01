import dayjs from 'dayjs';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { DeviceState, EncounterProgress, EncounterProgressInput, EncounterReadiness, PipelineActivityReading, WaitReason } from '@/Pipeline';
import { EncounterJobStatus, EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';
import { CurrentAnalysis } from '@/ViewModel/Encounter/Sheet/Value/CurrentAnalysis';
import { RankedPatient } from '@/ViewModel/Encounter/Sheet/Value/RankedPatient';
import { LoadedEncounter } from '@/ViewModel/Encounter/Sheet/Value/LoadedEncounter';
import { MissingSummary } from '@/ViewModel/Encounter/Sheet/Value/MissingSummary';
import { UnmeasuredVoice } from '@/ViewModel/Encounter/Sheet/Value/UnmeasuredVoice';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeItem = (step: StepKey, status: QueueItemStatus): QueueItem =>
    new QueueItem({ encounterId: ENCOUNTER_UUID, step, cursorUnit: CursorUnit.Ms, status });

const makeLoaded = (items: QueueItem[]): LoadedEncounter =>
    new LoadedEncounter(
        makeEncounter(),
        [new SpeechTurn('turn-0', 0, 1_000, 'Opening words.', 0.9, new SpeakerAttribution('patient'))],
        new RankedPatient(null, null),
        new MissingSummary(),
        new UnmeasuredVoice(),
        EncounterJobStatus.fromQueueItems(items, true),
        false,
    );

const makeQueued = (items: QueueItem[], runningStep: StepKey | null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        makeEncounter(),
        EncounterProgress.fromQueueItems(items, new EncounterProgressInput(3_120_000, 0)),
        runningStep,
        EncounterReadiness.fromQueueItems(items),
    );

describe('CurrentAnalysis.fromLoaded', () => {
    it('copies what the encounter sheet read and leaves the wait reason empty while not queued', () => {
        const items = [
            makeItem(StepKey.Asr, QueueItemStatus.Completed),
            makeItem(StepKey.SpeakerAttribution, QueueItemStatus.Completed),
            makeItem(StepKey.Prosody, QueueItemStatus.Completed),
        ];
        const currentAnalysis = CurrentAnalysis.fromLoaded(
            makeLoaded(items),
            QueueContent.EMPTY,
            PipelineActivityReading.initial(),
        );

        expect(currentAnalysis.isReadable).toBe(true);
        expect(currentAnalysis.isVoiceMeasured).toBe(true);
        expect(currentAnalysis.isSummaryWritten).toBe(true);
        expect(currentAnalysis.isAudioDestroyed).toBe(true);
        expect(currentAnalysis.hasSpeech).toBe(true);
        expect(currentAnalysis.pass.summaryJob).toBe(EncounterSummaryJobState.Missing);
        expect(currentAnalysis.pass.waitReason).toBeNull();
        expect(currentAnalysis.pass.isCharging).toBe(false);
    });

    it('copies the summary job state the queue carries', () => {
        const items = [makeItem(StepKey.EncounterSummary, QueueItemStatus.Pending)];
        const currentAnalysis = CurrentAnalysis.fromLoaded(
            makeLoaded(items),
            QueueContent.EMPTY,
            PipelineActivityReading.initial(),
        );

        expect(currentAnalysis.pass.summaryJob).toBe(EncounterSummaryJobState.Queued);
    });

    it('keeps the wait reason of the queue while the encounter is queued', () => {
        const items = [makeItem(StepKey.Prosody, QueueItemStatus.Pending)];
        const running = new QueueContent(makeQueued(items, StepKey.Prosody), [], WaitReason.ThermalModerateOrWorse);
        const waiting = new QueueContent(null, [makeQueued(items, null)], WaitReason.ChargingRequired);

        expect(
            CurrentAnalysis.fromLoaded(
                makeLoaded(items),
                running,
                PipelineActivityReading.initial(),
            ).pass.waitReason,
        ).toBe(WaitReason.ThermalModerateOrWorse);
        expect(
            CurrentAnalysis.fromLoaded(
                makeLoaded(items),
                waiting,
                PipelineActivityReading.initial(),
            ).pass.waitReason,
        ).toBe(WaitReason.ChargingRequired);
    });

    it('reads the charging state of the device', () => {
        const activity = PipelineActivityReading.initial().withLastDeviceState(
            DeviceState.unknown().withCharging(true),
        );

        expect(
            CurrentAnalysis.fromLoaded(makeLoaded([]), QueueContent.EMPTY, activity).pass.isCharging,
        ).toBe(true);
    });
});
