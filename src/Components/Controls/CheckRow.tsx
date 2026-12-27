import { Check } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Text } from '../Primitives/Text';

interface Props {
    title: string;
    isOn: boolean;
    onChange?: (isOn: boolean) => void;
    isDisabled?: boolean;
}

/** Grouped-list row ending with a 22 pt checkbox tinted green once checked. */
export function CheckRow({ title, isOn, onChange, isDisabled = false }: Props): React.JSX.Element {
    const isUnavailable = isDisabled || onChange === undefined;

    return (
        <Pressable
            onPress={() => onChange?.(!isOn)}
            disabled={isUnavailable}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isOn, disabled: isUnavailable }}
            accessibilityLabel={title}
            style={({ pressed }) => [STYLES.row, pressed && !isUnavailable && STYLES.pressed, isDisabled && STYLES.disabled]}
        >
            <Text style={STYLES.title}>{title}</Text>
            <View style={[STYLES.box, isOn && STYLES.boxChecked]}>
                {isOn ? <Check size={15} color={PaperInk.WHITE} strokeWidth={3} /> : null}
            </View>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    box: {
        width: 22,
        height: 22,
        borderRadius: 7,
        borderWidth: 1.5,
        borderColor: PaperInk.LINE_STRONG,
        alignItems: 'center',
        justifyContent: 'center',
    },
    boxChecked: { borderColor: PaperInk.PROGRESS, backgroundColor: PaperInk.PROGRESS },
    disabled: { opacity: 0.45 },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: {
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 8,
    },
    title: { flex: 1, fontSize: 16, color: PaperInk.TEXT },
});
