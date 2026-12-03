import type React from 'react';
import type { ReactNode } from 'react';
import { type KeyboardTypeOptions, type StyleProp, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';
import { Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';

interface Props {
    readonly value: string;
    readonly onChangeText: (value: string) => void;
    readonly label?: string;
    readonly placeholder?: string;
    readonly keyboardType?: KeyboardTypeOptions;
    readonly trailing?: ReactNode;
    readonly style?: StyleProp<ViewStyle>;
}

/** Dev console text field in the app look: small caption label above a plain input, like the vault form fields. */
export function DevConsoleField({
    value,
    onChangeText,
    label,
    placeholder,
    keyboardType,
    trailing,
    style,
}: Props): React.JSX.Element {
    const isNumeric = keyboardType === 'numeric';

    return (
        <View style={[STYLES.field, style]}>
            <View style={STYLES.texts}>
                {label != null ? <Text style={STYLES.label}>{label}</Text> : null}
                <TextInput
                    value={value}
                    onChangeText={onChangeText}
                    placeholder={placeholder}
                    placeholderTextColor={PaperInk.TEXT_SOFT}
                    keyboardType={keyboardType}
                    accessibilityLabel={label ?? placeholder}
                    style={Typeface.resolve(isNumeric ? { ...STYLES.input, ...STYLES.numeric } : STYLES.input)}
                />
            </View>
            {trailing}
        </View>
    );
}

const STYLES = StyleSheet.create({
    field: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 56,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        borderRadius: Metric.RADIUS_CARD,
        backgroundColor: PaperInk.PAPER,
    },
    input: { fontSize: 17, color: PaperInk.TEXT, paddingVertical: 2 },
    label: { fontSize: 12, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    numeric: { fontVariant: ['tabular-nums'] },
    texts: { flex: 1, gap: 2 },
});
