import type React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { ButtonKind, Panel, PillButton, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { ProgressView } from '@/ViewModel/PatientSearch/Synthesis/Value/ProgressView';

interface Props {
    view: ProgressView;
    onCancel?: () => void;
}

/** The synthesis being written; cancelling acts at once. */
export function ProgressCard({ view, onCancel }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel isTonal style={STYLES.card}>
            <View style={STYLES.head} accessibilityLiveRegion="polite">
                <ActivityIndicator size={16} color={PaperInk.PROGRESS} />
                <Text style={STYLES.title}>{view.title}</Text>
            </View>
            <Text style={STYLES.detail}>{view.detail}</Text>
            <PillButton label={LL.synthesis.cancel()} kind={ButtonKind.Outline} isCompact onPress={onCancel} />
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    card: { gap: 12 },
    detail: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    title: { flexShrink: 1, fontSize: 17, fontWeight: '600', color: PaperInk.TEXT },
});
