import { CircleAlert, LoaderCircle } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { WhisperTeacherForcingResult } from '../Data/WhisperTeacherForcingResult';

interface Props {
    readonly isLoading: boolean;
    readonly status: string | null;
    readonly error: string | null;
    readonly result: WhisperTeacherForcingResult | null;
    readonly onRun: () => void;
}

export const WhisperTeacherForcingCard = ({ isLoading, status, error, result, onRun }: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Whisper teacher-forcing benchmark (turbo .pte timings)</Text>
            <Text style={TypeScale.CAPTION}>
                Replays the reference tokens of the 20 podcast segments through turbo_encode + turbo_state (pushed to
                Documents), in both timestamps modes. The screen freezes during a mode: do not touch the device. Read
                peak RSS and threads from adb afterwards.
            </Text>
            <PillButton
                kind={ButtonKind.Tonal}
                label="Run 20-segment benchmark"
                onPress={onRun}
                icon={isLoading ? LoaderCircle : undefined}
                isDisabled={isLoading}
                height={48}
            />
            {status != null && <Text style={STYLES.status}>Status: {status}</Text>}
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
            {result != null && (
                <View style={STYLES.results}>
                    <Text style={STYLES.metric}>
                        Load {Math.round(result.loadMs)} ms — encoder [{result.encoderBackends}] — state [
                        {result.stateBackends}]
                    </Text>
                    {result.modes.map((mode) => (
                        <View key={mode.timestampsMode} style={STYLES.modeBlock}>
                            <Text style={[STYLES.metric, STYLES.modeTitle]}>
                                {mode.timestampsMode}: RTF {mode.realTimeFactor.toFixed(3)} ({Math.round(mode.wallMs)} ms /{' '}
                                {Math.round(mode.audioDurationMs)} ms audio)
                            </Text>
                            <Text style={STYLES.metric}>
                                encode {mode.encodeStats.getSummary()} ms · fill {mode.crossKvFillStats.getSummary()} ms · step{' '}
                                {mode.decodeStepStats.getSummary()} ms
                            </Text>
                            <Text style={STYLES.metric}>
                                argmax vs reference: {mode.nbTokensMatched}/{mode.nbTokensChecked}
                            </Text>
                            {mode.segments.map((segment) => (
                                <Text key={segment.segmentName} style={[STYLES.metric, STYLES.segment]}>
                                    {segment.segmentName}: {segment.nbSegments} seg, {segment.nbDecodeSteps} steps,{' '}
                                    {segment.nbTokensMatched}/{segment.nbTokensChecked} matched
                                </Text>
                            ))}
                        </View>
                    ))}
                </View>
            )}
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    metric: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.TEXT,
        fontVariant: ['tabular-nums'],
    },
    modeBlock: {
        gap: 2,
        marginTop: 6,
    },
    modeTitle: {
        fontWeight: '600',
    },
    results: {
        gap: 2,
    },
    segment: {
        color: PaperInk.TEXT_SOFT,
    },
    status: {
        ...TypeScale.CAPTION,
        fontVariant: ['tabular-nums'],
    },
});
