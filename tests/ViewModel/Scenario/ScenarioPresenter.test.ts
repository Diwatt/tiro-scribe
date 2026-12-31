jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { Localization } from '@/Localization';
import { Guest } from '@/Scenario/Value/Guest';
import { IngestProgress } from '@/Scenario/Value/IngestProgress';
import { Pack } from '@/Scenario/Value/Pack';
import { Session } from '@/Scenario/Value/Session';
import { ScenarioPresenter } from '@/ViewModel/Scenario/ScenarioPresenter';
import { ScenarioRunPhase } from '@/ViewModel/Scenario/Value/ScenarioRunPhase';

const localization = new Localization();
const LL = localization.getLL();
const formatter = new ScenarioPresenter(localization);

const makePack = (): Pack =>
    Pack.fromJson({
        version: 1,
        packId: 'metamorphose',
        guests: [
            {
                id: 'guest-1',
                label: 'Invité 1',
                sessions: [
                    { id: 'g1-s1', file: 'g1/s1.wav', recordedAt: '2026-01-05T09:00:00.000Z', durationSec: 1500 },
                    { id: 'g1-s2', file: 'g1/s2.wav', recordedAt: '2026-01-08T09:00:00.000Z', durationSec: 1500 },
                ],
            },
            {
                id: 'guest-2',
                label: 'Invité 2',
                sessions: [
                    { id: 'g2-s1', file: 'g2/s1.wav', recordedAt: '2026-01-05T09:00:00.000Z', durationSec: 1500 },
                ],
            },
        ],
        practitionerSample: { file: 'practitioner.wav', durationSec: 45 },
    });

describe('ScenarioPresenter', () => {
    it('shows the missing pack notice with the push command and retry action', () => {
        const view = formatter.getMissingPackView('/sdcard/files/scenario');

        expect(view.title).toBe(LL.scenario.title());
        expect(view.missingPackTitle).toBe(LL.scenario.missingPackTitle());
        expect(view.missingPackBody).toContain('/sdcard/files/scenario');
        expect(view.installCommand).toContain('adb push');
        expect(view.guests).toEqual([]);
        expect(view.ingestAllLabel).toBeNull();
        expect(view.reloadLabel).toBe(LL.scenario.reload());
        expect(view.resetLabel).toBe(LL.scenario.resetData());
    });

    it('shows the failure next to the missing pack notice', () => {
        const view = formatter.getMissingPackView('/sdcard/files/scenario', 'boom');

        expect(view.failureLabel).toContain('boom');
    });

    it('builds one guest row per guest with its session span and remaining count', () => {
        const pack = makePack();
        const dateFormat = LL.patientList.dateFormat();
        const firstDate = pack.guests[0]?.sessions[0]?.recordedAt.local().format(dateFormat) ?? '';
        const lastDate = pack.guests[0]?.sessions[1]?.recordedAt.local().format(dateFormat) ?? '';
        const view = formatter.getPackView(
            '/sdcard/files/scenario',
            pack,
            new Set(['g1-s1']),
            false,
            false,
            ScenarioRunPhase.Idle,
            null,
            null,
        );

        expect(view.missingPackTitle).toBeNull();
        expect(view.guests).toHaveLength(2);
        expect(view.guests[0]?.label).toBe('Invité 1');
        expect(view.guests[0]?.detail).toBe(
            LL.scenario.guestSessionsMany({ count: 2, first: firstDate, last: lastDate }),
        );
        expect(view.guests[0]?.actionLabel).toBe(LL.scenario.ingestGuestOne());
        expect(view.guests[0]?.isDone).toBe(false);
        expect(view.guests[1]?.detail).toBe(
            LL.scenario.guestSessionsOne({ date: pack.guests[1]?.sessions[0]?.recordedAt.local().format(dateFormat) }),
        );
        expect(view.guests[1]?.actionLabel).toBe(LL.scenario.ingestGuestOne());
        expect(view.ingestAllLabel).toBe(LL.scenario.ingestAll());
        expect(view.resetLabel).toBe(LL.scenario.resetData());
    });

    it('marks a fully ingested guest as done and offers no ingest-all action', () => {
        const view = formatter.getPackView(
            '/sdcard/files/scenario',
            makePack(),
            new Set(['g1-s1', 'g1-s2', 'g2-s1']),
            true,
            false,
            ScenarioRunPhase.Done,
            null,
            null,
        );

        expect(view.guests.every((guest) => guest.isDone)).toBe(true);
        expect(view.guests[0]?.actionLabel).toBe(LL.scenario.guestDone());
        expect(view.ingestAllLabel).toBeNull();
        expect(view.noticeLabel).toBe(LL.scenario.doneNotice());
        expect(view.therapist?.actionLabel).toBeNull();
    });

    it('offers the enrollment action while the practitioner voice is missing', () => {
        const view = formatter.getPackView(
            '/dir',
            makePack(),
            new Set(),
            false,
            false,
            ScenarioRunPhase.Idle,
            null,
            null,
        );

        expect(view.therapist?.label).toBe(LL.scenario.therapistNotEnrolled());
        expect(view.therapist?.actionLabel).toBe(LL.scenario.enrollTherapist());
    });

    it('shows the enrollment line with no action while the enrollment runs', () => {
        const view = formatter.getPackView(
            '/dir',
            makePack(),
            new Set(),
            false,
            true,
            ScenarioRunPhase.Idle,
            null,
            null,
        );

        expect(view.therapist?.label).toBe(LL.scenario.therapistEnrolling());
        expect(view.therapist?.actionLabel).toBeNull();
    });

    it('exposes pause while running and resume while paused', () => {
        const running = formatter.getPackView(
            '/dir',
            makePack(),
            new Set(),
            true,
            false,
            ScenarioRunPhase.Running,
            null,
            null,
        );
        const paused = formatter.getPackView(
            '/dir',
            makePack(),
            new Set(),
            true,
            false,
            ScenarioRunPhase.Paused,
            null,
            null,
        );

        expect(running.pauseActionLabel).toBe(LL.scenario.pause());
        expect(running.isRunning).toBe(true);
        expect(running.noticeLabel).toBeNull();
        expect(paused.pauseActionLabel).toBe(LL.scenario.resume());
        expect(paused.noticeLabel).toBe(LL.scenario.pausedNotice());
        expect(paused.isRunning).toBe(false);
    });

    it('formats the progress line with the session and the elapsed time', () => {
        const guest = new Guest('guest-1', 'Invité 1', [
            new Session('g1-s1', 'g1/s1.wav', makePack().guests[0]!.sessions[0]!.recordedAt, 1500),
        ]);
        const reading = formatter.getProgressView(
            new IngestProgress(guest, guest.sessions[0] as Session, 2, 4, 61_000),
        );

        expect(reading.sessionLabel).toBe(
            LL.scenario.progressSession({ guest: 'Invité 1', index: 2, total: 4 }),
        );
        expect(reading.elapsedLabel).toBe(LL.scenario.progressElapsed({ elapsed: '01:01' }));
    });
});
