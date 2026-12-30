import { ChevronDown, ChevronUp } from 'lucide-react-native';
import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { VoiceMeasureValue } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceMeasureValue';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import { VoiceWording } from '@/ViewModel/Encounter/Sheet/Voice/VoiceWording';

interface Props {
    measures: readonly VoiceMeasureValue[];
}

/** The encounter's raw figures behind a button, whatever the comparison says: always reachable, never in the way. */
export function VoiceMeasureList({ measures }: Props): React.JSX.Element | null {
    const { LL, locale } = useLocalization();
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
            {isOpen ? (
                <>
                    <Text style={STYLES.note}>{LL.voiceTab.measuresNote()}</Text>
                    {measures.map((measure) => (
                        <View key={measure.kind} style={STYLES.row}>
                            <Text style={STYLES.label}>{VoiceWording.getMeasureName(LL, measure.kind)}</Text>
                            <Text style={STYLES.value}>
                                {`${VoiceWording.formatValue(measure.kind, measure.value, locale)} ${VoiceWording.getUnit(LL, measure.kind)}`}
                            </Text>
                        </View>
                    ))}
                </>
            ) : null}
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
    label: { flexShrink: 1, fontSize: 14, color: PaperInk.TEXT },
    note: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED, paddingHorizontal: 14, paddingBottom: 8 },
    pressed: { opacity: 0.7 },
    row: {
        minHeight: 40,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingHorizontal: 14,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
    },
    title: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    value: { fontSize: 14, color: PaperInk.TEXT, fontVariant: [Typeface.TABULAR_NUMS] },
});
