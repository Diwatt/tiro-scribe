import { CircleAlert, RotateCcw, Share2 } from 'lucide-react-native';
import type React from 'react';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    readonly chargingSummary: string;
    readonly batterySummary: string;
    readonly baselineSummary: string;
    readonly logSizeSummary: string;
    readonly isLoading: boolean;
    readonly error: string | null;
    readonly onExport: () => void;
    readonly onReset: () => void;
}

export const TuningThrottleCard = ({
    chargingSummary,
    batterySummary,
    baselineSummary,
    logSizeSummary,
    isLoading,
    error,
    onExport,
    onReset,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Tuning &amp; StepJobThrottler</Text>
            <Text style={TypeScale.CAPTION}>
                The learned adaptive duty-cycle profile and the JSONL tuning journal (boot, model backends, segment
                plans, ASR segments, throttle adjustments, pass summaries). Export to share a full bench session, or
                reset to relearn from neutral.
            </Text>
            <Text style={TypeScale.CAPTION}>{chargingSummary}</Text>
            <Text style={TypeScale.CAPTION}>{batterySummary}</Text>
            <Text style={TypeScale.CAPTION}>{baselineSummary}</Text>
            <Text style={TypeScale.CAPTION}>{logSizeSummary}</Text>
            <PillButton
                kind={ButtonKind.Primary}
                label="Export tuning logs"
                onPress={onExport}
                icon={Share2}
                isLoading={isLoading}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <PillButton
                kind={ButtonKind.Outline}
                label="Reset tuning data"
                onPress={onReset}
                icon={RotateCcw}
                isLoading={isLoading}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};
