import dayjs from 'dayjs';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProgress, EncounterProgressInput, EncounterReadiness, WaitReason } from '@/Pipeline';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { QueuePosition } from '@/ViewModel/Encounter/Sheet/Value/QueuePosition';

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';
const OTHER_ENCOUNTER_UUID = '99999999-8888-7777-6666-555555555555';

const makeEncounter = (uuid: string): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeQueued = (uuid: string, isAsrDone: boolean): QueuedEncounterProgress => {
    const items = [
        new QueueItem({
            encounterId: uuid,
            step: StepKey.Vad,
            cursorUnit: CursorUnit.Ms,
            status: QueueItemStatus.Completed,
        }),
        new QueueItem({
            encounterId: uuid,
            step: StepKey.Asr,
            cursorUnit: CursorUnit.SegmentIndex,
            status: isAsrDone ? QueueItemStatus.Completed : QueueItemStatus.Pending,
        }),
    ];

    return new QueuedEncounterProgress(
        makeEncounter(uuid),
        EncounterProgress.fromQueueItems(items, new EncounterProgressInput(3_120_000, 0)),
        null,
        EncounterReadiness.fromQueueItems(items),
    );
};

describe('QueuePosition', () => {
    it('stays empty with no progress and no wait reason while the encounter is not queued', () => {
        const queuePosition = QueuePosition.fromQueue(QueueContent.EMPTY, ENCOUNTER_UUID);

        expect(queuePosition.progress).toBeNull();
        expect(queuePosition.waitReason).toBeNull();
        expect(queuePosition.isSameAs(QueuePosition.fromQueue(QueueContent.EMPTY, ENCOUNTER_UUID))).toBe(true);
    });

    it('reads the progress and the wait reason of the running encounter', () => {
        const running = new QueueContent(makeQueued(ENCOUNTER_UUID, false), [], WaitReason.ChargingRequired);

        const queuePosition = QueuePosition.fromQueue(running, ENCOUNTER_UUID);

        expect(queuePosition.progress).not.toBeNull();
        expect(queuePosition.waitReason).toBe(WaitReason.ChargingRequired);
    });

    it('reads the progress and the wait reason of a waiting encounter', () => {
        const waiting = new QueueContent(
            makeQueued(OTHER_ENCOUNTER_UUID, false),
            [makeQueued(ENCOUNTER_UUID, false)],
            WaitReason.ThermalModerateOrWorse,
        );

        const queuePosition = QueuePosition.fromQueue(waiting, ENCOUNTER_UUID);

        expect(queuePosition.progress).not.toBeNull();
        expect(queuePosition.waitReason).toBe(WaitReason.ThermalModerateOrWorse);
    });

    it('tells the same figures for a rebuilt queue content of another encounter', () => {
        const first = new QueueContent(
            makeQueued(OTHER_ENCOUNTER_UUID, false),
            [makeQueued(ENCOUNTER_UUID, false)],
        );
        const second = new QueueContent(
            makeQueued(OTHER_ENCOUNTER_UUID, true),
            [makeQueued(ENCOUNTER_UUID, false)],
        );

        expect(
            QueuePosition.fromQueue(first, ENCOUNTER_UUID).isSameAs(
                QueuePosition.fromQueue(second, ENCOUNTER_UUID),
            ),
        ).toBe(true);
    });

    it('differs once the encounter progress moves', () => {
        const before = new QueueContent(null, [makeQueued(ENCOUNTER_UUID, false)]);
        const after = new QueueContent(null, [makeQueued(ENCOUNTER_UUID, true)]);

        expect(
            QueuePosition.fromQueue(before, ENCOUNTER_UUID).isSameAs(
                QueuePosition.fromQueue(after, ENCOUNTER_UUID),
            ),
        ).toBe(false);
    });

    it('differs once the encounter leaves the queue', () => {
        const queued = new QueueContent(makeQueued(ENCOUNTER_UUID, false), []);

        expect(
            QueuePosition.fromQueue(queued, ENCOUNTER_UUID).isSameAs(
                QueuePosition.fromQueue(QueueContent.EMPTY, ENCOUNTER_UUID),
            ),
        ).toBe(false);
    });

    it('differs once the wait reason changes while the encounter waits', () => {
        const waiting = new QueueContent(null, [makeQueued(ENCOUNTER_UUID, false)], WaitReason.ChargingRequired);
        const paused = new QueueContent(null, [makeQueued(ENCOUNTER_UUID, false)], WaitReason.ProcessingFailed);

        expect(
            QueuePosition.fromQueue(waiting, ENCOUNTER_UUID).isSameAs(
                QueuePosition.fromQueue(paused, ENCOUNTER_UUID),
            ),
        ).toBe(false);
    });

    it('ignores a wait reason change while the encounter is not queued', () => {
        const paused = new QueueContent(null, [], WaitReason.ProcessingFailed);
        const waitingForCharge = new QueueContent(null, [], WaitReason.ChargingRequired);

        expect(
            QueuePosition.fromQueue(paused, ENCOUNTER_UUID).isSameAs(
                QueuePosition.fromQueue(waitingForCharge, ENCOUNTER_UUID),
            ),
        ).toBe(true);
    });
});
