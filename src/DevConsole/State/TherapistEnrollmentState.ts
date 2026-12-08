import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { CreateTherapistInput } from '@/Security/TherapistAccount';
import { FixtureException } from '../Exception/FixtureException';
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

    public readonly state$ = observable(new TherapistEnrollmentSnapshot());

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

    public setSegmentStartInput(input: string): void {
        this.state$.segmentStartInput.set(input);
    }

    public setSegmentEndInput(input: string): void {
        this.state$.segmentEndInput.set(input);
    }

    /** @throws {FixtureException} When the form is invalid or seeding fails, after reporting it in the state. */
    public async enroll(): Promise<void> {
        const recordingPath = this.state$.recordingPath.get();
        const voiceRange = this.getVoiceRange();
        this.state$.assign({ isLoading: true, error: null, notification: null });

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

            const therapist = await this.therapistSeeder.seedFromRecording(
                recordingPath,
                voiceRange,
                TherapistEnrollmentState.DEV_ACCOUNT,
            );
            this.state$.assign({
                enrolledTherapistUuid: therapist.getUuid(),
                notification: new ConsoleNotification(
                    `Therapist enrolled: ${therapist.getUuid()}`,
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
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    public dismissNotification(): void {
        this.state$.notification.set(null);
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
