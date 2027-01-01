import { Check, ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { PaperInk } from '@/theme/PaperInk';
import type { UnchangedAspectView } from '@/ViewModel/Encounter/Sheet/Voice/Value/UnchangedAspectView';

interface Props {
    aspects: readonly UnchangedAspectView[];
    onSelect?: (kind: ProsodyMeasureKind) => void;
}

/** The aspects of the voice that do not stand out, ticked, without figures; each opens when a target is given. */
export function VoiceUnchangedList({ aspects, onSelect }: Props): React.JSX.Element {
    return (
        <View style={STYLES.card}>
            {aspects.map((aspect, index) => (
                <Pressable
                    key={aspect.aspect}
                    style={({ pressed }) => [STYLES.row, index > 0 && STYLES.divided, pressed && STYLES.pressed]}
                    onPress={() => onSelect?.(aspect.kind)}
                    disabled={onSelect === undefined}
                    accessibilityRole={onSelect === undefined ? undefined : 'button'}
                >
                    <Check size={18} color={PaperInk.PROGRESS_INK} strokeWidth={2.6} />
                    <Text style={STYLES.label}>{aspect.label}</Text>
                    {onSelect === undefined ? null : (
                        <ChevronRight size={18} color={PaperInk.CHEVRON_SOFT} strokeWidth={2.4} />
                    )}
                </Pressable>
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        borderRadius: 20,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    divided: { borderTopWidth: 1, borderTopColor: PaperInk.LINE },
    label: { flex: 1, fontSize: 15, color: PaperInk.TEXT },
    pressed: { opacity: 0.7 },
    row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
});
