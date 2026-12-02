import { Circle, CircleAlert, CircleCheck, CircleX, LoaderCircle, Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Tag, Text } from '@/Components/Kit';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { ToneColor } from '@/theme/ToneColor';
import { TypeScale } from '@/theme/TypeScale';
import { type SmokeCheck, SmokeCheckStatus } from '../Data/SmokeCheck';
import { DevConsoleField } from './DevConsoleField';
import { SmokeCheckTone } from './SmokeCheckTone';

interface Props {
    readonly voiceWavPath: string;
    readonly isLoading: boolean;
    readonly checks: readonly SmokeCheck[];
    readonly verdict: SmokeCheckStatus;
    readonly error: string | null;
    readonly onWavPathChange: (path: string) => void;
    readonly onRun: () => void;
}

export const VadPitchSmokeCard = ({
    voiceWavPath,
    isLoading,
    checks,
    verdict,
    error,
    onWavPathChange,
    onRun,
}: Props): React.JSX.Element => {
    const getStatusIcon = (status: SmokeCheckStatus): typeof Circle => {
        switch (status) {
            case SmokeCheckStatus.Running:
                return LoaderCircle;
            case SmokeCheckStatus.Passed:
                return CircleCheck;
            case SmokeCheckStatus.Failed:
                return CircleX;
            default:
                return Circle;
        }
    };

    const renderCheck = (check: SmokeCheck): React.JSX.Element => {
        const CheckStatusIcon = getStatusIcon(check.status);
        const tone = SmokeCheckTone.of(check.status);
        const color = ToneColor.of(tone).foreground;

        return (
            <View key={check.id} style={STYLES.checkRow}>
                <CheckStatusIcon color={color} size={18} strokeWidth={2.2} />
                <View style={STYLES.checkContent}>
                    <View style={STYLES.checkHeader}>
                        <Text style={[STYLES.checkLabel, { color }]}>{check.label}</Text>
                        <Tag label={check.status.toUpperCase()} tone={tone} />
                    </View>
                    {check.summary.length > 0 && <Text style={STYLES.summary}>{check.summary}</Text>}
                    {check.failureReason != null && (
                        <Text style={[STYLES.summary, STYLES.failure]}>{check.failureReason}</Text>
                    )}
                </View>
            </View>
        );
    };

    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>VAD + Pitch smoke test</Text>
            <Text style={TypeScale.CAPTION}>
                Loads the real models (downloaded on first run) and checks them on known inputs: recorded speech and
                silence for VAD, 220/440/880 Hz tones and silence for Pitch
            </Text>
            <View style={STYLES.runRow}>
                <DevConsoleField
                    label="Voice .wav path (device Documents)"
                    value={voiceWavPath}
                    onChangeText={onWavPathChange}
                    style={STYLES.runInput}
                />
                <View style={STYLES.runInput}>
                    <PillButton
                        kind={ButtonKind.Tonal}
                        label="Run"
                        onPress={onRun}
                        icon={isLoading ? LoaderCircle : Play}
                        isDisabled={isLoading || voiceWavPath.length === 0}
                        height={48}
                    />
                </View>
            </View>
            <Tag label={`Verdict: ${verdict.toUpperCase()}`} tone={SmokeCheckTone.of(verdict)} />
            <View style={STYLES.checkList}>{checks.map(renderCheck)}</View>
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    checkContent: {
        flex: 1,
        gap: 2,
    },
    checkHeader: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
        justifyContent: 'space-between',
    },
    checkLabel: {
        flex: 1,
        fontSize: 15,
        fontWeight: '500',
    },
    checkList: {
        gap: 12,
    },
    checkRow: {
        flexDirection: 'row',
        gap: 10,
    },
    failure: {
        color: PaperInk.DANGER_INK,
    },
    runInput: {
        flex: 1,
        justifyContent: 'center',
    },
    runRow: {
        flexDirection: 'row',
        gap: 12,
    },
    summary: {
        ...TypeScale.FOOTNOTE,
        fontVariant: ['tabular-nums'],
    },
});
