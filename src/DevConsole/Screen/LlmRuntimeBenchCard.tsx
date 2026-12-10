import { CircleAlert, Cpu, RefreshCw } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    readonly error: string | null;
    readonly isRunning: boolean;
    readonly localBundlePath: string | null;
    readonly outputsPath: string | null;
    readonly report: string | null;
    readonly status: string;
    readonly onRefreshLocalBundle: () => void;
    readonly onRun: () => void;
}

export const LlmRuntimeBenchCard = ({
    error,
    isRunning,
    localBundlePath,
    outputsPath,
    report,
    status,
    onRefreshLocalBundle,
    onRun,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>LLM runtime (ExecuTorch)</Text>
            <Text style={TypeScale.CAPTION}>
                Frees every resident model, loads one LLM bundle and runs three prompts: a minimal one, the last
                encounter&apos;s collation delta, and a realistic French dialogue window. The runner is disposed at the end;
                available memory is read before load, after each prompt, after dispose and after a two-second settle.
                Nothing is sampled while a prompt runs: prefill and generate block the JS thread.
            </Text>
            <Text style={STYLES.status}>
                Local bundle: {localBundlePath ?? 'not found in Documents/llm-bench (model.pte + tokenizer.json)'}
            </Text>
            <PillButton
                kind={ButtonKind.Outline}
                label="Refresh local bundle"
                onPress={onRefreshLocalBundle}
                icon={RefreshCw}
                isLoading={false}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <PillButton
                kind={ButtonKind.Primary}
                label="Run LLM benchmark"
                onPress={onRun}
                icon={Cpu}
                isLoading={isRunning}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <Text style={STYLES.status}>Status: {status}</Text>
            {outputsPath != null && <Text style={STYLES.status}>Outputs: {outputsPath}</Text>}
            {report != null && <Text style={STYLES.report}>{report}</Text>}
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    report: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.TEXT,
        fontVariant: ['tabular-nums'],
    },
    status: {
        ...TypeScale.CAPTION,
        fontVariant: ['tabular-nums'],
    },
});
