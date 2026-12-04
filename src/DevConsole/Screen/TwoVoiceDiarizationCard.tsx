import { CircleAlert, Play } from 'lucide-react-native';
import type React from 'react';
import { ButtonKind, Notice, Panel, PillButton, SwitchRow, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { SmokeCheck, SmokeCheckStatus } from '../Data/SmokeCheck';
import { DevConsoleField } from './DevConsoleField';
import { SmokeCheckList } from './SmokeCheckList';

interface Props {
    readonly enrollmentWavFileName: string;
    readonly enrollmentFarWavFileName: string;
    readonly isTherapistReseedEnabled: boolean;
    readonly isLoading: boolean;
    readonly checks: readonly SmokeCheck[];
    readonly verdict: SmokeCheckStatus;
    readonly error: string | null;
    readonly onEnrollmentWavFileNameChange: (input: string) => void;
    readonly onEnrollmentFarWavFileNameChange: (input: string) => void;
    readonly onTherapistReseedChange: (input: boolean) => void;
    readonly onRun: () => void;
}

export const TwoVoiceDiarizationCard = ({
    enrollmentWavFileName,
    enrollmentFarWavFileName,
    isTherapistReseedEnabled,
    isLoading,
    checks,
    verdict,
    error,
    onEnrollmentWavFileNameChange,
    onEnrollmentFarWavFileNameChange,
    onTherapistReseedChange,
    onRun,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Two-voice diarization bench</Text>
            <Text style={TypeScale.CAPTION}>
                Seeds the therapist from the whole enrollment files (close always, far optional for bimodal runs; the
                real onboarding close capture by default), replays podcast_16k.wav through the synthetic microphone
                and reports the attribution facts. Requires the fixtures and the speaker model pushed to Documents.
            </Text>
            <DevConsoleField
                label="Enrollment close wav file name"
                value={enrollmentWavFileName}
                onChangeText={onEnrollmentWavFileNameChange}
            />
            <DevConsoleField
                label="Enrollment far wav file name (optional)"
                value={enrollmentFarWavFileName}
                onChangeText={onEnrollmentFarWavFileNameChange}
            />
            <SwitchRow
                title="Re-seed the therapist"
                detail="When off, the bench reuses the therapist already enrolled on the device"
                isOn={isTherapistReseedEnabled}
                onChange={onTherapistReseedChange}
            />
            <PillButton
                kind={ButtonKind.Primary}
                label="Run"
                onPress={onRun}
                icon={Play}
                isLoading={isLoading}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <SmokeCheckList verdict={verdict} checks={checks} />
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};
