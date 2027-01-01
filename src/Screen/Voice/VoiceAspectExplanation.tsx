import { ChevronLeft } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { AspectView } from '@/ViewModel/Voice/History/Value/AspectView';
import { VoiceHistoryMeasureCard } from './VoiceHistoryMeasureCard';

interface Props {
    aspect: AspectView;
    /** The back row, when the screen around has none of its own. */
    backLabel?: string;
    onBack?: () => void;
    onOpenEncounter?: (encounterId: string) => void;
}

/** One aspect opened: its state in words, then each of its measures encounter by encounter. */
export function VoiceAspectExplanation({ aspect, backLabel, onBack, onOpenEncounter }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.detail}>
            {backLabel === undefined ? null : (
                <Pressable style={STYLES.back} onPress={onBack} accessibilityRole="button">
                    <ChevronLeft size={22} color={PaperInk.INK} strokeWidth={2.4} />
                    <Text style={STYLES.backLabel}>{backLabel}</Text>
                </Pressable>
            )}
            <View style={STYLES.heading}>
                <Text style={STYLES.title} accessibilityRole="header">
                    {aspect.name}
                </Text>
                <Text style={STYLES.status}>{aspect.status}</Text>
                {aspect.figureLabel === null ? null : <Text style={STYLES.status}>{aspect.figureLabel}</Text>}
            </View>
            {aspect.measures.map((measure) => (
                <VoiceHistoryMeasureCard key={measure.kind} measure={measure} onOpenEncounter={onOpenEncounter} />
            ))}
            <Text style={STYLES.footnote}>{LL.voiceTab.disclaimer()}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
    backLabel: { fontSize: 17, color: PaperInk.INK },
    detail: { gap: 12 },
    footnote: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_SOFT, paddingHorizontal: 6 },
    heading: { gap: 4, paddingHorizontal: 4 },
    status: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    title: { fontSize: 26, fontWeight: '700', color: PaperInk.TEXT },
});
