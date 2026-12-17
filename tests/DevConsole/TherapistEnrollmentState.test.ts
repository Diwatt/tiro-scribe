jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { NotificationKind } from '@/DevConsole/Value/ConsoleNotification';
import { CaptureAssertion } from '@/DevConsole/E2e/CaptureAssertion';
import { FixtureException } from '@/DevConsole/Exception/FixtureException';
import { EnrollmentRecording } from '@/DevConsole/Seed/EnrollmentRecording';
import { TherapistEnrollmentState } from '@/DevConsole/State/TherapistEnrollmentState';

const RECORDING_PATH = '/documents/scene_01.wav';

const createDependencies = () => ({
    therapistSeeder: { seedFromRecording: jest.fn() },
    logger: { error: jest.fn() },
});

type Dependencies = ReturnType<typeof createDependencies>;

const createState = (dependencies: Dependencies): TherapistEnrollmentState =>
    new TherapistEnrollmentState(dependencies.therapistSeeder as never, dependencies.logger as never);

const fillForm = (state: TherapistEnrollmentState, recordingPath: string, start: string, end: string): void => {
    state.setRecordingPath(recordingPath);
    state.setSegmentStartInput(start);
    state.setSegmentEndInput(end);
};

describe('TherapistEnrollmentState', () => {
    let dependencies: Dependencies;

    beforeEach(() => {
        dependencies = createDependencies();
    });

    describe('form setters', () => {
        it('keeps the raw inputs as typed', () => {
            const state = createState(dependencies);

            fillForm(state, RECORDING_PATH, '0', '2000');

            expect(state.state$.recordingPath.get()).toBe(RECORDING_PATH);
            expect(state.state$.segmentStartInput.get()).toBe('0');
            expect(state.state$.segmentEndInput.get()).toBe('2000');
        });
    });

    describe('isFormValid', () => {
        it('accepts a recording path with a start before the end', () => {
            const state = createState(dependencies);
            fillForm(state, RECORDING_PATH, '0', '2000');

            expect(state.isFormValid()).toBe(true);
        });

        it('rejects an empty recording path', () => {
            const state = createState(dependencies);
            fillForm(state, '', '0', '2000');

            expect(state.isFormValid()).toBe(false);
        });

        it('rejects a non-numeric bound', () => {
            const state = createState(dependencies);
            fillForm(state, RECORDING_PATH, 'abc', '2000');

            expect(state.isFormValid()).toBe(false);
        });

        it('rejects an empty bound', () => {
            const state = createState(dependencies);
            fillForm(state, RECORDING_PATH, '', '2000');

            expect(state.isFormValid()).toBe(false);
        });

        it('rejects a range where end is not after start', () => {
            const state = createState(dependencies);
            fillForm(state, RECORDING_PATH, '2000', '2000');

            expect(state.isFormValid()).toBe(false);
        });
    });

    describe('onboarding presets', () => {
        it('enrolls close only from the whole close fixture', async () => {
            const state = createState(dependencies);
            jest.spyOn(CaptureAssertion, 'readFixtureDurationMs').mockResolvedValue(7082);
            dependencies.therapistSeeder.seedFromRecording.mockResolvedValueOnce({ getUuid: () => 'therapist-uuid-9' });

            await state.enrollOnboardingClose();

            expect(state.state$.recordingPath.get().endsWith(TherapistEnrollmentState.CLOSE_FILE_NAME)).toBe(true);
            expect(state.state$.segmentStartInput.get()).toBe('0');
            expect(state.state$.segmentEndInput.get()).toBe('7082');
            expect(state.state$.farRecordingPath.get()).toBe('');
            expect(dependencies.therapistSeeder.seedFromRecording).toHaveBeenCalledTimes(1);
            expect(dependencies.therapistSeeder.seedFromRecording).toHaveBeenCalledWith(
                expect.stringContaining(TherapistEnrollmentState.CLOSE_FILE_NAME),
                expect.objectContaining({ startMs: 0, endMs: 7082 }),
                expect.objectContaining({ email: 'dev@tiro-scribe.local' }),
                null,
            );
        });

        it('enrolls close + far from the whole fixture files', async () => {
            const state = createState(dependencies);
            jest.spyOn(CaptureAssertion, 'readFixtureDurationMs').mockResolvedValue(7082);
            dependencies.therapistSeeder.seedFromRecording.mockResolvedValueOnce({ getUuid: () => 'therapist-uuid-9' });

            await state.enrollOnboardingFar();

            const farArgument = dependencies.therapistSeeder.seedFromRecording.mock.calls[0][3];
            expect(farArgument).toBeInstanceOf(EnrollmentRecording);
            expect((farArgument as EnrollmentRecording).recordingPath.endsWith(TherapistEnrollmentState.FAR_FILE_NAME)).toBe(true);
            expect(state.state$.notification.get()?.message).toContain('close + far biocodes');
        });

        it('reports an error and seeds nothing when the fixture is missing', async () => {
            const state = createState(dependencies);
            jest.spyOn(CaptureAssertion, 'readFixtureDurationMs').mockRejectedValue(new Error('missing fixture'));

            await state.enrollOnboardingClose();

            expect(dependencies.therapistSeeder.seedFromRecording).not.toHaveBeenCalled();
            expect(state.state$.error.get()).toBe('missing fixture');
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Error);
        });
    });

    describe('enroll', () => {
        it('seeds the therapist from the form and reports the uuid', async () => {
            const state = createState(dependencies);
            fillForm(state, RECORDING_PATH, '0', '2000');
            dependencies.therapistSeeder.seedFromRecording.mockResolvedValueOnce({ getUuid: () => 'therapist-uuid-9' });

            await state.enroll();

            expect(dependencies.therapistSeeder.seedFromRecording).toHaveBeenCalledWith(
                RECORDING_PATH,
                expect.objectContaining({ startMs: 0, endMs: 2_000 }),
                expect.objectContaining({ email: 'dev@tiro-scribe.local' }),
                null,
            );
            expect(state.state$.enrolledTherapistUuid.get()).toBe('therapist-uuid-9');
            expect(state.state$.notification.get()?.message).toBe('Therapist enrolled: therapist-uuid-9 (close biocode)');
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Success);
            expect(state.state$.isLoading.get()).toBe(false);
        });

        it('rejects an empty recording path without seeding', async () => {
            const state = createState(dependencies);
            fillForm(state, '', '0', '2000');

            await expect(state.enroll()).rejects.toMatchObject({ code: 'SOURCE_AUDIO_REQUIRED' });

            expect(dependencies.therapistSeeder.seedFromRecording).not.toHaveBeenCalled();
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Error);
        });

        it('rejects a range where end is not after start without seeding', async () => {
            const state = createState(dependencies);
            fillForm(state, RECORDING_PATH, '2000', '2000');

            await expect(state.enroll()).rejects.toMatchObject({ code: 'INVALID_SEGMENT' });

            expect(dependencies.therapistSeeder.seedFromRecording).not.toHaveBeenCalled();
        });

        it('wraps a seeding failure in a FixtureException and reports it', async () => {
            const state = createState(dependencies);
            fillForm(state, RECORDING_PATH, '0', '2000');
            dependencies.therapistSeeder.seedFromRecording.mockRejectedValueOnce(new Error('Range starts out of bounds'));

            await expect(state.enroll()).rejects.toThrow(FixtureException);

            expect(state.state$.error.get()).toBe('Range starts out of bounds');
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Error);
            expect(state.state$.isLoading.get()).toBe(false);
        });
    });

    describe('dismissNotification', () => {
        it('clears the notification', async () => {
            const state = createState(dependencies);
            fillForm(state, '', '0', '2000');
            await state.enroll().catch(() => undefined);

            state.dismissNotification();

            expect(state.state$.notification.get()).toBeNull();
        });
    });
});
