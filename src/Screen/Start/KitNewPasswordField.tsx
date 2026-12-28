import type React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@/Components';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';

interface Props {
    label: string;
    value: string;
    isEditable: boolean;
    hasLine?: boolean;
    onChange?: (value: string) => void;
}

/** One masked field of the kit new-password form. */
export function KitNewPasswordField({ label, value, isEditable, hasLine = false, onChange }: Props): React.JSX.Element {
    return (
        <View style={[STYLES.field, hasLine && STYLES.fieldLine]}>
            <Text style={STYLES.fieldLabel}>{label}</Text>
            <TextInput
                value={value}
                onChangeText={onChange}
                secureTextEntry
                editable={isEditable}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={label}
                style={Typeface.resolve(STYLES.input)}
            />
        </View>
    );
}

const STYLES = StyleSheet.create({
    field: { paddingHorizontal: Metric.GUTTER, paddingVertical: 10, gap: 2 },
    fieldLabel: { fontSize: 12, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    fieldLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: PaperInk.LINE },
    input: { fontSize: 17, color: PaperInk.TEXT, paddingVertical: 4 },
});
