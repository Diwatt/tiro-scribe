import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';
import { VoiceHabitProgress } from './VoiceHabitProgress';

interface Props {
    view: VoiceHistoryView;
}

/** The sentence to read first, then how many encounters are missing while the habit is learned. */
export function VoiceHistoryHeadlineCard({ view }: Props): React.JSX.Element {
    return (
        <Panel isPadded={false} style={STYLES.card}>
            <View style={STYLES.content}>
                <Text style={STYLES.context}>{view.heading.context}</Text>
                <Text style={STYLES.headline}>{view.headline.title}</Text>
                {view.headline.detail === null ? null : <Text style={STYLES.detail}>{view.headline.detail}</Text>}
            </View>
            {view.progress === null ? null : (
                <View style={STYLES.progress}>
                    <VoiceHabitProgress progress={view.progress} />
                </View>
            )}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    card: { borderRadius: 22 },
    content: { gap: 10, padding: 18 },
    context: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    detail: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
    headline: { fontSize: 19, lineHeight: 26, fontWeight: '600', color: PaperInk.TEXT },
    progress: {
        flexDirection: 'row',
        paddingVertical: 12,
        paddingHorizontal: 18,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
    },
});
