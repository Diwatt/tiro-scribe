import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Panel, Text } from '@/Components';
import { VoiceHabitProgress } from '@/Screen/Voice/VoiceHabitProgress';
import { PaperInk } from '@/theme/PaperInk';
import type { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';

interface Props {
    view: BuildingVoiceView;
    onOpenHistory?: () => void;
}

/** Before the habit exists: the sentence to read first, then how many encounters are missing. */
export function VoiceLearningCard({ view, onOpenHistory }: Props): React.JSX.Element {
    const headline = view.headline;

    return (
        <Panel isPadded={false} style={STYLES.card}>
            <View style={STYLES.content}>
                {view.context === null ? null : <Text style={STYLES.context}>{view.context}</Text>}
                <Text style={STYLES.title} accessibilityRole="header">
                    {headline.title}
                </Text>
                {headline.detail === null ? null : <Text style={STYLES.detail}>{headline.detail}</Text>}
            </View>
            <Pressable
                style={({ pressed }) => [STYLES.progress, pressed && STYLES.pressed]}
                onPress={onOpenHistory}
                disabled={onOpenHistory === undefined}
                accessibilityRole={onOpenHistory === undefined ? undefined : 'button'}
            >
                <VoiceHabitProgress progress={view.progress} />
                {onOpenHistory === undefined ? null : (
                    <ChevronRight size={16} color={PaperInk.CHEVRON_SOFT} strokeWidth={2.4} />
                )}
            </Pressable>
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    card: { borderRadius: 22 },
    content: { gap: 12, padding: 18 },
    context: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED },
    detail: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
    pressed: { opacity: 0.7 },
    progress: {
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 18,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
    },
    title: { fontSize: 21, lineHeight: 28, fontWeight: '600', color: PaperInk.TEXT },
});
