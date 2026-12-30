import type React from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceHistoryMeasureView } from '@/ViewModel/Voice/History/Value/VoiceHistoryMeasureView';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    measures: readonly VoiceHistoryMeasureView[];
    selectedKind: ProsodyMeasureKind | null;
    onSelectKind?: (kind: ProsodyMeasureKind) => void;
}

/** Horizontal chips selecting the measure shown in the voice history. */
export function VoiceHistoryMeasureSelector({ measures, selectedKind, onSelectKind }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={STYLES.selector}
            accessibilityRole="radiogroup"
            accessibilityLabel={LL.voiceHistory.measureSelectorLabel()}
        >
            {measures.map((measure) => {
                const isSelected = measure.kind === selectedKind;

                return (
                    <Pressable
                        key={measure.kind}
                        onPress={() => onSelectKind?.(measure.kind)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isSelected }}
                        style={({ pressed }) => [
                            STYLES.chip,
                            isSelected && STYLES.chipSelected,
                            pressed && STYLES.chipPressed,
                        ]}
                    >
                        <Text style={[STYLES.chipLabel, isSelected && STYLES.chipLabelSelected]} numberOfLines={1}>
                            {measure.name}
                        </Text>
                    </Pressable>
                );
            })}
        </ScrollView>
    );
}

const STYLES = StyleSheet.create({
    chip: {
        minHeight: Metric.TOUCH,
        justifyContent: 'center',
        paddingHorizontal: 14,
        borderRadius: 22,
        backgroundColor: PaperInk.CHIP,
    },
    chipLabel: { fontSize: 14, fontWeight: '500', color: PaperInk.TEXT_MUTED },
    chipLabelSelected: { color: PaperInk.TEXT, fontWeight: '600' },
    chipPressed: { opacity: 0.75 },
    chipSelected: { backgroundColor: PaperInk.CARD, borderWidth: 1, borderColor: PaperInk.LINE_BUTTON },
    selector: { gap: 8, paddingVertical: 2 },
});
