import { CircleAlert, LoaderCircle } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { WhisperFreeDecodeResult } from '../Data/WhisperFreeDecodeResult';

interface Props {
    readonly isLoading: boolean;
    readonly status: string | null;
    readonly error: string | null;
    readonly result: WhisperFreeDecodeResult | null;
    readonly onRun: () => void;
}

export const WhisperFreeDecodeCard = ({ isLoading, status, error, result, onRun }: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Whisper free-decode benchmark (production decoding loop)</Text>
            <Text style={TypeScale.CAPTION}>
                Transcribes the 27 podcast segments with the production WhisperEngine. Relaunch the app first for a fresh
                process. Results are written next to the segments; read peak RSS and threads from adb afterwards.
            </Text>
            <PillButton
                kind={ButtonKind.Tonal}
                label="Run 27-segment free decode"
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
                        {result.engineName} {result.engineVersion} — load {Math.round(result.loadMs)} ms
                        — [{result.encoderFileName} + {result.stateFileName}]
                    </Text>
                    <Text style={STYLES.metric}>
                        RTF {result.realTimeFactor.toFixed(3)} ({Math.round(result.wallMs)} ms / {Math.round(result.audioDurationMs)} ms
                        audio) — {result.nbLoopBreaks} loop break(s)
                    </Text>
                    {result.segments.map((segment) => (
                        <Text key={segment.segmentNumber} style={[STYLES.metric, STYLES.segment]}>
                             s{String(segment.segmentNumber).padStart(2, '0')}: {segment.nbGeneratedTokens} tok,{' '}
                            {segment.nbDecodeSteps} steps, RTF {segment.realTimeFactor.toFixed(2)}, enc{' '}
                            {Math.round(segment.encodeMs)} ms, dec {Math.round(segment.decodeMs)} ms
                            {segment.nbLoopBreaks > 0 ? `, loop@${segment.loopBreakMs ?? '?'}ms` : ''}
                            {segment.isTruncated ? ', truncated' : ''}
                        </Text>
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
