import { observable } from '@legendapp/state';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { CreateTherapistInput } from '@/Security/TherapistAccount';
import { CaptureAssertion } from '../E2e/CaptureAssertion';
import { FixtureException } from '../Exception/FixtureException';
import { EnrollmentRecording } from '../Seed/EnrollmentRecording';
import { TherapistSeeder } from '../Seed/TherapistSeeder';
import { ConsoleNotification, NotificationKind } from '../Value/ConsoleNotification';
import { TherapistEnrollmentSnapshot } from '../Value/TherapistEnrollmentSnapshot';
import { TimeRange } from '../Value/TimeRange';

/** ViewModel of the Psy tab: enroll the dev therapist from a time range of a recording. */
export class TherapistEnrollmentState {
    /** The dev therapist every enrollment-based bench seeds: shared by the Psy tab and the benches. */
    public static readonly DEV_ACCOUNT: CreateTherapistInput = {
        email: 'dev@tiro-scribe.local',
        password: 'dev-password-123',
        defaultLanguageTag: 'fr',
        qualifications: ['Psychiatrist'],
        experience: '5',
        methods: ['CBT'],
    };

    /** The onboarding fixture captures pushed under Documents, enrollable in one tap. */
    public static readonly CLOSE_FILE_NAME = 'onboarding-close-16k.wav';

    public static readonly FAR_FILE_NAME = 'onboarding-far-16k.wav';

    public readonly state$ = observable(new TherapistEnrollmentSnapshot());

    private enrollmentInFlight: Promise<void> | null = null;

    public constructor(
        private readonly therapistSeeder: TherapistSeeder,
        private readonly logger: AppLogger,
    ) {}

    public isFormValid(): boolean {
        return this.state$.recordingPath.get().length > 0 && this.getVoiceRange().isValid();
    }

    public setRecordingPath(path: string): void {
        this.state$.recordingPath.set(path);
    }

    public setFarRecordingPath(path: string): void {
        this.state$.farRecordingPath.set(path);
    }

    public setSegmentStartInput(input: string): void {
        this.state$.segmentStartInput.set(input);
    }

    public setSegmentEndInput(input: string): void {
        this.state$.segmentEndInput.set(input);
    }

    /** @throws {FixtureException} When the form is invalid or seeding fails, after reporting it in the state. */
    public enroll(): Promise<void> {
        return this.runEnrollmentFlight(() => this.enrollFromForm());
    }

    /** Preset: the onboarding close fixture, whole file as the voice segment.
     * @throws {FixtureException} When the fixture is missing or unreadable, after reporting it in the state. */
    public async applyOnboardingClosePreset(): Promise<void> {
        const closePath = TherapistEnrollmentState.getDocumentsPath(TherapistEnrollmentState.CLOSE_FILE_NAME);
        try {
            const durationMs = await CaptureAssertion.readFixtureDurationMs(closePath);
            this.state$.assign({
                recordingPath: closePath,
                farRecordingPath: '',
                segmentStartInput: '0',
                segmentEndInput: String(durationMs),
                error: null,
            });
        } catch (error) {
            this.reportPresetError(error);
            throw new FixtureException(
                error instanceof Error ? error.message : String(error),
                'FIXTURE_NOT_FOUND',
                error instanceof Error ? error : undefined,
            );
        }
    }

    /** Preset: close enrollment plus the far fixture as the far reference.
     * @throws {FixtureException} When a fixture is missing or unreadable, after reporting it in the state. */
    public async applyOnboardingFarPreset(): Promise<void> {
        const farPath = TherapistEnrollmentState.getDocumentsPath(TherapistEnrollmentState.FAR_FILE_NAME);
        try {
            const closePath = TherapistEnrollmentState.getDocumentsPath(TherapistEnrollmentState.CLOSE_FILE_NAME);
            const closeDurationMs = await CaptureAssertion.readFixtureDurationMs(closePath);
            await CaptureAssertion.readFixtureDurationMs(farPath);
            this.state$.assign({
                recordingPath: closePath,
                farRecordingPath: farPath,
                segmentStartInput: '0',
                segmentEndInput: String(closeDurationMs),
                error: null,
            });
        } catch (error) {
            this.reportPresetError(error);
            throw new FixtureException(
                error instanceof Error ? error.message : String(error),
                'FIXTURE_NOT_FOUND',
                error instanceof Error ? error : undefined,
            );
        }
    }

    public enrollOnboardingClose(): Promise<void> {
        return this.runEnrollmentFlight(async () => {
            try {
                await this.applyOnboardingClosePreset();
                await this.enrollFromForm();
            } catch {
                // already reported in the state by the preset or the enrollment
            }
        });
    }

    public enrollOnboardingFar(): Promise<void> {
        return this.runEnrollmentFlight(async () => {
            try {
                await this.applyOnboardingFarPreset();
                await this.enrollFromForm();
            } catch {
                // already reported in the state by the preset or the enrollment
            }
        });
    }

    public dismissNotification(): void {
        this.state$.notification.set(null);
    }

    private async enrollFromForm(): Promise<void> {
        const recordingPath = this.state$.recordingPath.get();
        const voiceRange = this.getVoiceRange();
        this.state$.assign({ error: null, notification: null });

        try {
            if (recordingPath.length === 0) {
                throw new FixtureException(
                    'Recording path is required to enroll the dev therapist',
                    'SOURCE_AUDIO_REQUIRED',
                );
            }
            if (!voiceRange.isValid()) {
                throw new FixtureException(
                    `Invalid segment: start=${voiceRange.startMs}ms, end=${voiceRange.endMs}ms`,
                    'INVALID_SEGMENT',
                );
            }

            const farRecordingPath = this.state$.farRecordingPath.get().trim();
            const farRecording =
                farRecordingPath.length > 0
                    ? new EnrollmentRecording(
                          farRecordingPath,
                          new TimeRange(0, await CaptureAssertion.readFixtureDurationMs(farRecordingPath)),
                      )
                    : null;
            const therapist = await this.therapistSeeder.seedFromRecording(
                recordingPath,
                voiceRange,
                TherapistEnrollmentState.DEV_ACCOUNT,
                farRecording,
            );
            this.state$.assign({
                enrolledTherapistUuid: therapist.getUuid(),
                notification: new ConsoleNotification(
                    `Therapist enrolled: ${therapist.getUuid()} (${farRecording === null ? 'close biocode' : 'close + far biocodes'})`,
                    NotificationKind.Success,
                ),
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.assign({
                error: message,
                notification: new ConsoleNotification(message, NotificationKind.Error),
            });
            this.logger.error('TherapistEnrollmentState: enrollment failed', {
                message,
                stack: error instanceof Error ? error.stack : undefined,
            });
            if (error instanceof FixtureException) {
                throw error;
            }
            throw new FixtureException(
                message,
                'THERAPIST_ONBOARDING_FAILED',
                error instanceof Error ? error : undefined,
            );
        }
    }

    /** One enrollment at a time: a second tap while a flight is open shares it
     * instead of launching a second seed, and the lock always releases. */
    private runEnrollmentFlight(work: () => Promise<void>): Promise<void> {
        if (this.enrollmentInFlight !== null) {
            return this.enrollmentInFlight;
        }
        this.state$.isLoading.set(true);
        const flight = Promise.resolve()
            .then(work)
            .finally(() => {
                this.enrollmentInFlight = null;
                this.state$.isLoading.set(false);
            });
        this.enrollmentInFlight = flight;

        return flight;
    }

    private reportPresetError(error: unknown): void {
        const message = error instanceof Error ? error.message : String(error);
        this.state$.assign({
            error: message,
            notification: new ConsoleNotification(message, NotificationKind.Error),
        });
        this.logger.error('TherapistEnrollmentState: onboarding preset failed', { message });
    }

    private static getDocumentsPath(fileName: string): string {
        return `${Paths.document.uri.replace('file://', '')}${fileName}`;
    }

    /** Parses the raw inputs; an unparsable bound yields NaN, which makes the range invalid. */
    private getVoiceRange(): TimeRange {
        return new TimeRange(
            Number.parseInt(this.state$.segmentStartInput.get(), 10),
            Number.parseInt(this.state$.segmentEndInput.get(), 10),
        );
    }
}

Container.register(
    TherapistEnrollmentState,
    () => new TherapistEnrollmentState(Container.get(TherapistSeeder), Container.get(AppLogger)),
);
