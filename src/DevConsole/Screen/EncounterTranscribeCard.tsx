import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { FileText, MessagesSquare, Users } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextInput, useTheme } from 'react-native-paper';
import { ThemedIcon } from '@/Components';
import type { SpeechTurn } from '@/Entity';
import { PipelinePhase, type PipelineTimings } from '@/Pipeline';
import type { ExtendedTheme } from '@/theme/AppTheme';

dayjs.extend(utc);

const TranscribeButtonIcon = ThemedIcon.create({ icon: MessagesSquare, size: 18, colorToken: 'onPrimary' });
const DiarizeButtonIcon = ThemedIcon.create({ icon: Users, size: 18, colorToken: 'onPrimary' });
const OpenDetailButtonIcon = ThemedIcon.create({ icon: FileText, size: 18, colorToken: 'onSecondaryContainer' });

const THERAPIST_LABEL = 'therapist';

interface Props {
    readonly datPath: string;
    readonly isLoading: boolean;
    readonly speechTurns: SpeechTurn[];
    readonly diarized: boolean;
    readonly elapsedMs: number | null;
    readonly timings: PipelineTimings | null;
    readonly error: string | null;
    readonly onDatPathChange: (path: string) => void;
    readonly onTranscribe: () => void;
    readonly onDiarize: () => void;
    readonly onOpenDetail?: () => void;
}

export const EncounterTranscribeCard = ({
    datPath,
    isLoading,
    speechTurns,
    diarized,
    elapsedMs,
    timings,
    error,
    onDatPathChange,
    onTranscribe,
    onDiarize,
    onOpenDetail,
}: Props): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();
    const isDialog = diarized && speechTurns.length > 0;

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    Encounter Transcription (Pull Pipeline)
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Encrypted encounter recording (.dat) → native pull decryption → VAD segmentation → Parakeet ASR.
                    Diarize replays the stream once more and labels every speechTurn patient/therapist against the
                    enrolled biocode (calibrated threshold 0.40).
                </Text>
                <TextInput
                    mode="outlined"
                    label=".dat path (device files)"
                    value={datPath}
                    onChangeText={onDatPathChange}
                    style={{ marginBottom: 12 }}
                />
                <View style={STYLES.buttons}>
                    <Button
                        mode="contained"
                        onPress={onTranscribe}
                        loading={isLoading}
                        disabled={isLoading || datPath.length === 0}
                        icon={TranscribeButtonIcon}
                        style={STYLES.button}>
                        Transcribe
                    </Button>
                    <Button
                        mode="contained-tonal"
                        onPress={onDiarize}
                        disabled={isLoading || speechTurns.length === 0}
                        icon={DiarizeButtonIcon}
                        style={STYLES.button}>
                        Diarize
                    </Button>
                </View>
                {speechTurns.length > 0 && (
                    <View style={[STYLES.buttons, STYLES.openDetail]}>
                        <Button
                            mode="contained-tonal"
                            onPress={onOpenDetail}
                            disabled={onOpenDetail === undefined}
                            icon={OpenDetailButtonIcon}
                            style={STYLES.button}>
                            Open Encounter Detail
                        </Button>
                    </View>
                )}
                {error != null && (
                    <Text variant="bodySmall" style={{ color: theme.colors.error, marginTop: 8 }}>
                        {error}
                    </Text>
                )}
                {elapsedMs != null && (
                    <Text variant="bodySmall" style={{ marginTop: 8 }}>
                        {speechTurns.length} speech turn(s) in {elapsedMs} ms{diarized ? ' · diarized' : ''}
                    </Text>
                )}
                {timings != null && (
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>
                        decrypt {timings.getMs(PipelinePhase.Decrypt)} ms · convert {timings.getMs(PipelinePhase.Convert)} ms · vad{' '}
                        {timings.getMs(PipelinePhase.Vad)} ms · cut {timings.getMs(PipelinePhase.Cut)} ms · asr {timings.getMs(PipelinePhase.Asr)} ms
                    </Text>
                )}
                {speechTurns.length > 0 && (
                    <View style={STYLES.results}>
                        {isDialog
                            ? speechTurns.map((speechTurn) => <DialogBubble key={speechTurn.id} speechTurn={speechTurn} />)
                            : speechTurns.map((speechTurn) => (
                                  <Text key={speechTurn.id} variant="bodySmall">
                                      [{speechTurn.startTime}–{speechTurn.endTime} ms]
                                      {speechTurn.languageTag ? ` (${speechTurn.languageTag})` : ''} {speechTurn.text}
                                  </Text>
                              ))}
                    </View>
                )}
            </Card.Content>
        </Card>
    );
};

interface BubbleProps {
    readonly speechTurn: SpeechTurn;
}

const DialogBubble = ({ speechTurn }: BubbleProps): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();
    const isTherapist = speechTurn.speakerLabel === THERAPIST_LABEL;
    const surface = isTherapist ? theme.colors.primaryContainer : theme.colors.surfaceVariant;
    const onSurface = isTherapist ? theme.colors.onPrimaryContainer : theme.colors.onSurfaceVariant;

    return (
        <View style={isTherapist ? STYLES.therapistRow : STYLES.patientRow}>
            <View style={[STYLES.bubble, { backgroundColor: surface }]}>
                <Text variant="bodySmall" style={{ color: onSurface }}>
                    {speechTurn.text}
                </Text>
                <Text variant="labelSmall" style={{ color: onSurface, opacity: 0.7, marginTop: 2 }}>
                    {isTherapist ? 'Therapist' : 'Patient'} · {dayjs.utc(speechTurn.startTime).format('mm:ss')}
                </Text>
            </View>
        </View>
    );
};

const STYLES = StyleSheet.create({
    buttons: {
        flexDirection: 'row',
        gap: 8,
    },
    button: {
        flex: 1,
    },
    openDetail: {
        marginTop: 8,
    },
    results: {
        gap: 4,
        marginTop: 8,
    },
    therapistRow: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
    },
    patientRow: {
        flexDirection: 'row',
        justifyContent: 'flex-start',
    },
    bubble: {
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
        maxWidth: '85%',
        marginVertical: 2,
    },
});
