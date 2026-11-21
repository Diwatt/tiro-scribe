import { FileAudio, UserRound } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextInput, useTheme } from 'react-native-paper';
import { ThemedIcon } from '@/Components';
import type { ExtendedTheme } from '@/theme/AppTheme';

const FileAudioFieldIcon = ThemedIcon.create({ icon: FileAudio, size: 20, colorToken: 'onSurfaceVariant' });
const UserRoundButtonIcon = ThemedIcon.create({ icon: UserRound, size: 18, colorToken: 'onPrimary' });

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
}: Props): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    Voice ID — therapist enrollment
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Pick a recording (wav/pcm) and the ~5 s window where only the therapist speaks. Creates the
                    therapist biocode from that voice segment.
                </Text>
                <TextInput
                    mode="outlined"
                    placeholder="Recording path"
                    value={recordingPath}
                    onChangeText={onRecordingPathChange}
                    right={
                        firstUnencryptedPath.length > 0 ? (
                            <TextInput.Icon icon={FileAudioFieldIcon} onPress={onPickFirstUnencrypted} />
                        ) : undefined
                    }
                />
                <View style={STYLES.segmentRow}>
                    <TextInput
                        mode="outlined"
                        label="Start (ms)"
                        keyboardType="numeric"
                        value={segmentStartInput}
                        onChangeText={onSegmentStartChange}
                        style={STYLES.segmentInput}
                    />
                    <TextInput
                        mode="outlined"
                        label="End (ms)"
                        keyboardType="numeric"
                        value={segmentEndInput}
                        onChangeText={onSegmentEndChange}
                        style={STYLES.segmentInput}
                    />
                </View>
                <Button
                    mode="contained"
                    onPress={onEnroll}
                    loading={isLoading}
                    disabled={isLoading || !isFormValid}
                    icon={UserRoundButtonIcon}
                >
                    Enroll therapist
                </Button>
            </Card.Content>
        </Card>
    );
};

const STYLES = StyleSheet.create({
    segmentInput: {
        flex: 1,
    },
    segmentRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 12,
    },
});
