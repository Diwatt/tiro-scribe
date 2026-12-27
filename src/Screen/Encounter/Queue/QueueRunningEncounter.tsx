import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ProgressBar, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { RunningEncounter } from '@/Screen/Display';
import { StageState } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    encounter: RunningEncounter;
    /** True while the pass waits inside a failed-pass backoff: the detail
     * reads the retry wording, never an activity that is not running. */
    isWaitingForRetry?: boolean;
    onPress?: () => void;
}

/** The encounter the worker processes: its stages and their progress. */
export function QueueRunningEncounter(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const runningStage = props.encounter.stages.find((stage) => stage.state === StageState.Running);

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
                            progress={
                                stage.state === StageState.Done ? 1 : stage.state === StageState.Running ? props.encounter.runningProgress : 0
                            }
                            height={5}
                            label={stage.title}
                        />
                        <Text
                            style={[
                                STYLES.stageLabel,
                                stage.state === StageState.Running && STYLES.stageLabelRunning,
                                stage.state === StageState.Todo && STYLES.stageLabelTodo,
                            ]}
                        >
                            {stage.title}
                        </Text>
                    </View>
                ))}
            </View>
            <Text style={STYLES.muted}>
                {props.isWaitingForRetry
                    ? LL.queue.retryWait()
                    : runningStage
                      ? LL.queue.runningDetail({
                            stage: runningStage.title,
                            percent: Math.round(props.encounter.runningProgress * 100),
                        })
                      : LL.queue.resumes()}
            </Text>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    card: { gap: 14, padding: 16, borderRadius: 22, backgroundColor: PaperInk.CARD },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    label: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    muted: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    pressed: { opacity: 0.8 },
    stage: { flex: 1, gap: 6 },
    stageLabel: { fontSize: 12, fontWeight: '500', color: PaperInk.TEXT },
    stageLabelRunning: { fontWeight: '700' },
    stageLabelTodo: { color: PaperInk.TEXT_SOFT },
    stages: { flexDirection: 'row', gap: 6 },
});
