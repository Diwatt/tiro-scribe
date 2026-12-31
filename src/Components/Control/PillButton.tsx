import type { LucideIcon } from 'lucide-react-native';
import type React from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';
import { Metric } from '@/theme/Metric';
import { Text } from '../Primitive/Text';
import { ButtonKind } from '../Primitive/ButtonKind';
import { ButtonPalette } from '../Primitive/ButtonPalette';

interface Props {
    label: string;
    onPress?: () => void;
    kind?: ButtonKind;
    icon?: LucideIcon;
    leading?: ReactNode;
    isDisabled?: boolean;
    isLoading?: boolean;
    isCompact?: boolean;
    height?: number;
}

/**
 * Pill button: ink (primary action), outline (secondary action), light (on dark grounds).
 * Full width by default; compact is a content-sized chip for secondary actions inside a card.
 */
export function PillButton({
    label,
    onPress,
    kind = ButtonKind.Primary,
    icon: Icon,
    leading,
    isDisabled = false,
    isLoading = false,
    isCompact = false,
    height = 56,
}: Props): React.JSX.Element {
    const isUnavailable = isDisabled || isLoading;
    const palette = isUnavailable ? ButtonPalette.DISABLED : ButtonPalette.of(kind);
    const buttonHeight = isCompact ? Metric.PILL_CHIP_HEIGHT : height;
    const labelSize =
        buttonHeight <= Metric.PILL_IN_CARD_HEIGHT ? 15 : buttonHeight <= Metric.PILL_COMPACT_HEIGHT ? 16 : 17;

    return (
        <Pressable
            onPress={onPress}
            disabled={isUnavailable}
            accessibilityRole="button"
            accessibilityState={{ disabled: isUnavailable, busy: isLoading }}
            style={({ pressed }) => [
                STYLES.button,
                isCompact && STYLES.compact,
                {
                    minHeight: buttonHeight,
                    borderRadius: buttonHeight / 2,
                    backgroundColor: palette.background,
                    borderColor: palette.border,
                    opacity: pressed ? 0.8 : 1,
                },
            ]}
        >
            {leading}
            {isLoading ? (
                <ActivityIndicator size={isCompact ? 14 : 18} color={palette.text} />
            ) : Icon ? (
                <Icon size={isCompact ? 16 : 18} color={palette.text} strokeWidth={2.4} />
            ) : null}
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
    compact: { alignSelf: 'flex-start', gap: 6, paddingHorizontal: 16 },
    label: { fontWeight: '600' },
});
