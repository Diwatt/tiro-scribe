import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, ProgressBar, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { RunningEncounterView } from '@/ViewModel/Queue/Value/RunningEncounterView';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';

interface Props {
    encounter: RunningEncounterView;
    onPress?: () => void;
    onReadTranscript?: () => void;
}

/** The encounter the worker processes: its stages and their progress. */
export function QueueRunningEncounter(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Pressable
            onPress={props.onPress}
            disabled={props.onPress === undefined}
            accessibilityRole="button"
            style={({ pressed }) => [STYLES.card, pressed && props.onPress !== undefined && STYLES.pressed]}
        >
            <View style={STYLES.head}>
                <Text style={STYLES.label}>{props.encounter.label}</Text>
                <Text style={STYLES.muted}>{props.encounter.duration}</Text>
            </View>
            <View style={STYLES.stages}>
                {props.encounter.stages.map((stage) => (
                    <View key={stage.title} style={STYLES.stage}>
                        <ProgressBar
                            progress={stage.getProgress(props.encounter.runningProgress)}
                            height={5}
                            label={stage.title}
                        />
                        <Text
                            style={[
                                STYLES.stageLabel,
                                stage.state === AnalysisStageStatus.Running && STYLES.stageLabelRunning,
                                stage.state === AnalysisStageStatus.Todo && STYLES.stageLabelTodo,
                            ]}
                        >
                            {stage.title}
                        </Text>
                    </View>
                ))}
            </View>
            {props.encounter.isReadable && props.encounter.remainingLabel !== null ? (
                <View style={STYLES.readable}>
                    <Text style={STYLES.muted}>
                        <Text style={STYLES.readableStrong}>{LL.queue.readable()}</Text>
                        {` · ${props.encounter.remainingLabel}`}
                    </Text>
                    {props.onReadTranscript === undefined ? null : (
                        <PillButton
                            label={LL.queue.readTranscript()}
                            kind={ButtonKind.Outline}
                            isCompact
                            onPress={props.onReadTranscript}
                        />
                    )}
                </View>
            ) : (
                <Text style={STYLES.muted}>{props.encounter.detail}</Text>
            )}
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    card: { gap: 14, padding: 16, borderRadius: 22, backgroundColor: PaperInk.CARD },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    label: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    muted: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    pressed: { opacity: 0.8 },
    readable: { alignItems: 'flex-start', gap: 10 },
    readableStrong: { fontWeight: '700', color: PaperInk.TEXT },
    stage: { flex: 1, gap: 6 },
    stageLabel: { fontSize: 12, fontWeight: '500', color: PaperInk.TEXT },
    stageLabelRunning: { fontWeight: '700' },
    stageLabelTodo: { color: PaperInk.TEXT_SOFT },
    stages: { flexDirection: 'row', gap: 6 },
});
