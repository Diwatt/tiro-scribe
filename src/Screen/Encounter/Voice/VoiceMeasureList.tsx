import { ChevronDown, ChevronUp } from 'lucide-react-native';
import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import type { VoiceMeasureValue } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceMeasureValue';

interface Props {
    measures: readonly VoiceMeasureValue[];
}

/** The encounter's raw figures behind a button, whatever the comparison says: always reachable, never in the way. */
export function VoiceMeasureList({ measures }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();
    const [isOpen, setIsOpen] = useState(false);
    if (measures.length === 0) {
        return null;
    }
    const Chevron = isOpen ? ChevronUp : ChevronDown;

    return (
        <View style={STYLES.card}>
            <Pressable
                style={({ pressed }) => [STYLES.header, pressed && STYLES.pressed]}
                onPress={() => setIsOpen(!isOpen)}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
            >
                <Text style={STYLES.title}>{isOpen ? LL.voiceTab.measuresHide() : LL.voiceTab.measuresShow()}</Text>
                <Chevron size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
            </Pressable>
            {isOpen
                ? measures.map((measure) => (
                      <View key={measure.kind} style={STYLES.row}>
                          <View style={STYLES.texts}>
                              <Text style={STYLES.label}>{measure.name}</Text>
                              {measure.note === null ? null : <Text style={STYLES.note}>{measure.note}</Text>}
                          </View>
                          <Text style={STYLES.value}>{measure.valueLabel}</Text>
                      </View>
                  ))
                : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        borderRadius: 20,
        borderWidth: 1,
        borderColor: PaperInk.LINE_BUTTON,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    header: {
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
    },
    label: { fontSize: 14, color: PaperInk.TEXT },
    note: { fontSize: 12, lineHeight: 16, color: PaperInk.TEXT_MUTED },
    pressed: { opacity: 0.7 },
    row: {
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingVertical: 6,
        paddingHorizontal: 14,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
    },
    texts: { flexShrink: 1 },
    title: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    value: { fontSize: 14, color: PaperInk.TEXT, fontVariant: [Typeface.TABULAR_NUMS] },
});
