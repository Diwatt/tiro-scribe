import type React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { ButtonKind, Panel, PillButton, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { ComparisonKind } from '@/ViewModel/Encounter/Note/Value/ComparisonKind';
import type { ComparisonStatusView } from '@/ViewModel/Encounter/Note/Value/ComparisonStatusView';

interface Props {
    view: ComparisonStatusView;
    onRetry?: () => void;
}

/** The comparison when there is no difference to read: waiting, running, identical or failed. */
export function ComparisonStatusCard({ view, onRetry }: Props): React.JSX.Element {
    return (
        <Panel style={STYLES.card}>
            <View style={STYLES.head}>
                {view.kind === ComparisonKind.Running ? <ActivityIndicator size={18} color={PaperInk.PROGRESS} /> : null}
                <Text style={STYLES.title}>{view.title}</Text>
            </View>
            <Text style={STYLES.body}>{view.body}</Text>
            {view.actionLabel === null ? null : (
                <PillButton label={view.actionLabel} kind={ButtonKind.Outline} height={50} onPress={onRetry} />
            )}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    body: { fontSize: 15, lineHeight: 22, color: PaperInk.TEXT_READING },
    card: { gap: 8, paddingVertical: 14 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    title: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', color: PaperInk.TEXT },
});
