import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import { FixtureIngestState } from '../State/FixtureIngestState';
import { TherapistEnrollmentState } from '../State/TherapistEnrollmentState';
import { TherapistEnrollmentCard } from './TherapistEnrollmentCard';

export const EnrollmentTab = observer(function EnrollmentTab(): React.JSX.Element {
    const fixtureIngest = Container.get(FixtureIngestState);
    const therapistEnrollment = Container.get(TherapistEnrollmentState);
    const enrollment = therapistEnrollment.state$.get();

    return (
        <TherapistEnrollmentCard
            recordingPath={enrollment.recordingPath}
            segmentStartInput={enrollment.segmentStartInput}
            segmentEndInput={enrollment.segmentEndInput}
            firstUnencryptedPath={fixtureIngest.getFirstUnencryptedPath()}
            isFormValid={therapistEnrollment.isFormValid()}
            isLoading={enrollment.isLoading}
            onRecordingPathChange={(path) => therapistEnrollment.setRecordingPath(path)}
            onPickFirstUnencrypted={() => therapistEnrollment.setRecordingPath(fixtureIngest.getFirstUnencryptedPath())}
            onSegmentStartChange={(input) => therapistEnrollment.setSegmentStartInput(input)}
            onSegmentEndChange={(input) => therapistEnrollment.setSegmentEndInput(input)}
            onEnroll={() => {
                therapistEnrollment.enroll().catch(() => undefined);
            }}
            onOnboardingClose={() => {
                therapistEnrollment.enrollOnboardingClose().catch(() => undefined);
            }}
            onOnboardingFar={() => {
                therapistEnrollment.enrollOnboardingFar().catch(() => undefined);
            }}
        />
    );
});
