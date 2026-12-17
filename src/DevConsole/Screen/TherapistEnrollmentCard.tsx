import { FileAudio, UserRound } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Panel, PillButton, RoundIconButton, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { TypeScale } from '@/theme/TypeScale';
import { DevConsoleField } from './DevConsoleField';

interface Props {
    readonly recordingPath: string;
    readonly segmentStartInput: string;
    readonly segmentEndInput: string;
    readonly firstUnencryptedPath: string;
    readonly isFormValid: boolean;
    readonly isLoading: boolean;
    readonly onRecordingPathChange: (path: string) => void;
    readonly onPickFirstUnencrypted: () => void;
    readonly onSegmentStartChange: (input: string) => void;
    readonly onSegmentEndChange: (input: string) => void;
    readonly onEnroll: () => void;
    readonly onOnboardingClose: () => void;
    readonly onOnboardingFar: () => void;
}

export const TherapistEnrollmentCard = ({
    recordingPath,
    segmentStartInput,
    segmentEndInput,
    firstUnencryptedPath,
    isFormValid,
    isLoading,
    onRecordingPathChange,
    onPickFirstUnencrypted,
    onSegmentStartChange,
    onSegmentEndChange,
    onEnroll,
    onOnboardingClose,
    onOnboardingFar,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Voice ID — therapist enrollment</Text>
            <Text style={TypeScale.CAPTION}>
                Pick a recording (wav/pcm) and the ~5 s span where only the therapist speaks. Creates the
                therapist biocode from that voice segment.
            </Text>
            <DevConsoleField
                placeholder="Recording path"
                value={recordingPath}
                onChangeText={onRecordingPathChange}
                trailing={
                    firstUnencryptedPath.length > 0 ? (
                        <RoundIconButton
                            icon={FileAudio}
                            label="Use the first unencrypted file"
                            onPress={onPickFirstUnencrypted}
                        />
                    ) : undefined
                }
            />
            <View style={STYLES.segmentRow}>
                <DevConsoleField
                    label="Start (ms)"
                    keyboardType="numeric"
                    value={segmentStartInput}
                    onChangeText={onSegmentStartChange}
                    style={STYLES.segmentInput}
                />
                <DevConsoleField
                    label="End (ms)"
                    keyboardType="numeric"
                    value={segmentEndInput}
                    onChangeText={onSegmentEndChange}
                    style={STYLES.segmentInput}
                />
            </View>
            <View style={STYLES.presetRow}>
                <PillButton
                    label="Onboarding (close)"
                    kind={ButtonKind.Outline}
                    onPress={onOnboardingClose}
                    isDisabled={isLoading}
                    isCompact
                />
                <PillButton
                    label="Onboarding (far)"
                    kind={ButtonKind.Outline}
                    onPress={onOnboardingFar}
                    isDisabled={isLoading}
                    isCompact
                />
            </View>
            <PillButton
                kind={ButtonKind.Primary}
                label="Enroll therapist"
                onPress={onEnroll}
                icon={UserRound}
                isLoading={isLoading}
                isDisabled={!isFormValid}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    presetRow: {
        flexDirection: 'row',
        gap: 8,
    },
    segmentInput: {
        flex: 1,
    },
    segmentRow: {
        flexDirection: 'row',
        gap: 12,
    },
});
