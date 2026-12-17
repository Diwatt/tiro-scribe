import { CircleAlert, Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, SectionLabel, SwitchRow, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { SmokeCheck, SmokeCheckStatus } from '../Value/SmokeCheck';
import { DevConsoleField } from './DevConsoleField';
import { SmokeCheckList } from './SmokeCheckList';

interface Props {
    readonly enrollmentWavFileName: string;
    readonly enrollmentFarWavFileName: string;
    readonly isTherapistReseedEnabled: boolean;
    readonly purgeUuid: string;
    readonly purgeReport: string | null;
    readonly isLoading: boolean;
    readonly checks: readonly SmokeCheck[];
    readonly verdict: SmokeCheckStatus;
    readonly error: string | null;
    readonly onEnrollmentWavFileNameChange: (input: string) => void;
    readonly onEnrollmentFarWavFileNameChange: (input: string) => void;
    readonly onTherapistReseedChange: (input: boolean) => void;
    readonly onPurgeUuidChange: (input: string) => void;
    readonly onPurge: () => void;
    readonly onRun: () => void;
    readonly calibrationTherapistStartMs: string;
    readonly calibrationTherapistEndMs: string;
    readonly calibrationPatientStartMs: string;
    readonly calibrationPatientEndMs: string;
    readonly calibrationIsLoading: boolean;
    readonly calibrationChecks: readonly SmokeCheck[];
    readonly calibrationVerdict: SmokeCheckStatus;
    readonly calibrationError: string | null;
    readonly onCalibrationTherapistStartChange: (input: string) => void;
    readonly onCalibrationTherapistEndChange: (input: string) => void;
    readonly onCalibrationPatientStartChange: (input: string) => void;
    readonly onCalibrationPatientEndChange: (input: string) => void;
    readonly onRunCalibration: () => void;
}

export const TwoVoiceDiarizationCard = ({
    enrollmentWavFileName,
    enrollmentFarWavFileName,
    isTherapistReseedEnabled,
    purgeUuid,
    purgeReport,
    isLoading,
    checks,
    verdict,
    error,
    onEnrollmentWavFileNameChange,
    onEnrollmentFarWavFileNameChange,
    onTherapistReseedChange,
    onPurgeUuidChange,
    onPurge,
    onRun,
    calibrationTherapistStartMs,
    calibrationTherapistEndMs,
    calibrationPatientStartMs,
    calibrationPatientEndMs,
    calibrationIsLoading,
    calibrationChecks,
    calibrationVerdict,
    calibrationError,
    onCalibrationTherapistStartChange,
    onCalibrationTherapistEndChange,
    onCalibrationPatientStartChange,
    onCalibrationPatientEndChange,
    onRunCalibration,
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
            <DevConsoleField
                label="Encounter uuid to purge (optional)"
                value={purgeUuid}
                onChangeText={onPurgeUuidChange}
            />
            <PillButton
                kind={ButtonKind.Outline}
                label="Purge bench encounters"
                onPress={onPurge}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            {purgeReport != null && <Text style={TypeScale.CAPTION}>{purgeReport}</Text>}
            <SectionLabel label="Speaker threshold calibration" />
            <Text style={TypeScale.CAPTION}>
                Chunked voice vectors from two known solo ranges of podcast_16k.wav, scored against both profiles:
                the genuine and impostor distributions behind the therapist naming floor.
            </Text>
            <View style={STYLES.rangeRow}>
                <DevConsoleField
                    label="Therapist start (ms)"
                    keyboardType="numeric"
                    value={calibrationTherapistStartMs}
                    onChangeText={onCalibrationTherapistStartChange}
                    style={STYLES.rangeInput}
                />
                <DevConsoleField
                    label="Therapist end (ms)"
                    keyboardType="numeric"
                    value={calibrationTherapistEndMs}
                    onChangeText={onCalibrationTherapistEndChange}
                    style={STYLES.rangeInput}
                />
            </View>
            <View style={STYLES.rangeRow}>
                <DevConsoleField
                    label="Patient start (ms)"
                    keyboardType="numeric"
                    value={calibrationPatientStartMs}
                    onChangeText={onCalibrationPatientStartChange}
                    style={STYLES.rangeInput}
                />
                <DevConsoleField
                    label="Patient end (ms)"
                    keyboardType="numeric"
                    value={calibrationPatientEndMs}
                    onChangeText={onCalibrationPatientEndChange}
                    style={STYLES.rangeInput}
                />
            </View>
            <PillButton
                kind={ButtonKind.Outline}
                label="Run calibration"
                onPress={onRunCalibration}
                isLoading={calibrationIsLoading}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <SmokeCheckList verdict={calibrationVerdict} checks={calibrationChecks} />
            {calibrationError != null && <Notice text={calibrationError} icon={CircleAlert} tone={Tone.Danger} />}
            <SmokeCheckList verdict={verdict} checks={checks} />
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    rangeInput: {
        flex: 1,
    },
    rangeRow: {
        flexDirection: 'row',
        gap: 12,
    },
});
