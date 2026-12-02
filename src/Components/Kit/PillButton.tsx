import type { LucideIcon } from 'lucide-react-native';
import type React from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Metric } from '@/theme/Metric';
import { Text } from './Text';
import { ButtonKind } from './ButtonKind';
import { ButtonPalette } from './ButtonPalette';

interface Props {
    label: string;
    onPress?: () => void;
    kind?: ButtonKind;
    icon?: LucideIcon;
    leading?: ReactNode;
    isDisabled?: boolean;
    height?: number;
}

/** Full-width pill button: ink (primary, once per screen), tonal, light (on dark grounds) or outline. */
export function PillButton({
    label,
    onPress,
    kind = ButtonKind.Primary,
    icon: Icon,
    leading,
    isDisabled = false,
    height = 56,
}: Props): React.JSX.Element {
    const palette = isDisabled ? ButtonPalette.DISABLED : ButtonPalette.of(kind);
    const labelSize = height <= Metric.PILL_COMPACT_HEIGHT ? 15 : 17;

    return (
        <Pressable
            onPress={onPress}
            disabled={isDisabled}
            accessibilityRole="button"
            accessibilityState={{ disabled: isDisabled }}
            style={({ pressed }) => [
                STYLES.button,
                {
                    minHeight: height,
                    borderRadius: height / 2,
                    backgroundColor: palette.background,
                    borderColor: palette.border,
                    opacity: pressed ? 0.8 : 1,
                },
            ]}
        >
            {leading}
            {Icon ? <Icon size={18} color={palette.text} strokeWidth={2.4} /> : null}
            <Text style={[STYLES.label, { color: palette.text, fontSize: labelSize }]}>{label}</Text>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    button: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        paddingHorizontal: 20,
        borderWidth: 1,
    },
    label: { fontWeight: '600' },
});
