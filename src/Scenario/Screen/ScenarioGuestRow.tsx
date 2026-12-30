import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { ScenarioGuestView } from '@/ViewModel/Scenario/Value/ScenarioGuestView';

interface Props {
    guest: ScenarioGuestView;
    isDisabled?: boolean;
    onIngest?: (guestId: string) => void;
}

/** One guest row of the scenario loader: label, session span and the remaining-sessions action. */
export function ScenarioGuestRow({ guest, isDisabled = false, onIngest }: Props): React.JSX.Element {
    const isUnavailable = isDisabled || guest.isDone;

    return (
        <Pressable
            onPress={() => onIngest?.(guest.id)}
            disabled={isUnavailable}
            accessibilityRole="button"
            accessibilityState={{ disabled: isUnavailable }}
            style={({ pressed }) => [STYLES.row, pressed && !isUnavailable && STYLES.pressed]}
        >
            <View style={STYLES.texts}>
                <Text style={STYLES.label}>{guest.label}</Text>
                <Text style={STYLES.detail}>{guest.detail}</Text>
                <Text style={[STYLES.action, guest.isDone && STYLES.actionDone]}>{guest.actionLabel}</Text>
            </View>
            {guest.isDone ? null : <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />}
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    action: { fontSize: 14, fontWeight: '600', color: PaperInk.ACCENT },
    actionDone: { color: PaperInk.TEXT_MUTED },
    detail: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    label: { fontSize: 16, color: PaperInk.TEXT },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: {
        minHeight: 62,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    texts: { flex: 1, gap: 2 },
});
