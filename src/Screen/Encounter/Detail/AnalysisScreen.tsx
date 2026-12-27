import { Check } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { LargeTitle, NavigationBar, ScreenFrame, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { type AnalysisStage, AnalysisStatus, StageState } from '@/Screen/Display';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    encounterLabel: string;
    stages: readonly AnalysisStage[];
    status?: AnalysisStatus | null;
    onBack?: () => void;
}

/** Per-encounter analysis follow-up, read-only: the six stages and the queue state. */
export function AnalysisScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const status = props.status ?? null;

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.shell.back()} onBack={props.onBack} />
            <LargeTitle title={LL.analysis.title()} subtitle={props.encounterLabel} isCompact />
            {status === null ? null : (
                <View style={[STYLES.status, status.isActive() ? STYLES.statusActive : STYLES.statusWaiting]}>
                    <Text style={[STYLES.statusTitle, status.isActive() ? STYLES.statusInkActive : STYLES.statusInkWaited]}>
                        {status.title}
                    </Text>
                    {status.detail === null ? null : (
                        <Text style={[STYLES.statusDetail, status.isActive() ? STYLES.statusInkActive : STYLES.statusInkWaited]}>
                            {status.detail}
                        </Text>
                    )}
                </View>
            )}
            <View style={STYLES.list}>
                {props.stages.map((stage, index) => (
                    <View key={stage.title} style={[STYLES.stage, index < props.stages.length - 1 && STYLES.line]}>
                        <View style={[STYLES.dot, STYLES[stage.state]]}>
                            {stage.state === StageState.Done ? (
                                <Check size={12} color={PaperInk.WHITE} strokeWidth={3.4} />
                            ) : null}
                            {stage.state === StageState.Ask ? <Text style={STYLES.question}>?</Text> : null}
                        </View>
                        <View style={STYLES.flex}>
                            <Text style={STYLES.title}>{stage.title}</Text>
                            {stage.detail === '' ? null : <Text style={STYLES.detail}>{stage.detail}</Text>}
                        </View>
                    </View>
                ))}
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    [StageState.Ask]: { backgroundColor: PaperInk.OCHRE },
    [StageState.Done]: { backgroundColor: PaperInk.PROGRESS },
    [StageState.Running]: { borderWidth: 2, borderColor: PaperInk.PROGRESS },
    [StageState.Todo]: { borderWidth: 2, borderColor: PaperInk.LINE_STRONG },
    detail: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    flex: { flex: 1, gap: 1 },
    line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: PaperInk.LINE },
    list: {
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 4,
        borderRadius: Metric.RADIUS_CARD,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    question: { fontSize: 13, fontWeight: '800', color: PaperInk.WHITE },
    stage: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6 },
    status: { gap: 2, padding: 14, borderRadius: Metric.RADIUS_CARD },
    statusActive: { backgroundColor: PaperInk.PROGRESS_SOFT },
    statusDetail: { fontSize: 13, lineHeight: 18 },
    statusInkActive: { color: PaperInk.PROGRESS_INK },
    statusInkWaited: { color: PaperInk.PENDING_INK },
    statusTitle: { fontSize: 15, fontWeight: '600' },
    statusWaiting: { backgroundColor: PaperInk.PENDING_SOFT },
    title: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
