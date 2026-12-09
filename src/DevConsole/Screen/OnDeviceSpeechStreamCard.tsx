import { CircleAlert, Play, Square } from 'lucide-react-native';
import type React from 'react';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    readonly error: string | null;
    readonly isRunning: boolean;
    readonly report: string | null;
    readonly onRunContinuous: () => void;
    readonly onRunWithGaps: () => void;
    readonly onStop: () => void;
}

export const OnDeviceSpeechStreamCard = ({
    error,
    isRunning,
    report,
    onRunContinuous,
    onRunWithGaps,
    onStop,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>On-device speech (stream)</Text>
            <Text style={TypeScale.CAPTION}>
                Feeds the fixture to the OS engine chunk by chunk (250 ms), as the live capture will, instead of handing
                it a file. The gap run injects one second of silence every ten seconds: the word timestamps must stay on
                the session timeline, with no cumulative drift.
            </Text>
            <PillButton
                kind={ButtonKind.Primary}
                label="Run stream (continuous)"
                onPress={onRunContinuous}
                icon={Play}
                isLoading={isRunning}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <PillButton
                kind={ButtonKind.Outline}
                label="Run stream (gaps)"
                onPress={onRunWithGaps}
                icon={Play}
                isLoading={isRunning}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <PillButton
                kind={ButtonKind.Outline}
                label="Stop"
                onPress={onStop}
                icon={Square}
                isLoading={false}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            {report != null && <Text style={TypeScale.CAPTION}>{report}</Text>}
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};
