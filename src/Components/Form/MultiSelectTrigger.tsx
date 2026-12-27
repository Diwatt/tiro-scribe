import type React from 'react';
import { Pressable, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import { Text } from '@/Components/Primitives';
import type { ExtendedTheme } from '../../theme/AppTheme';
import { MultiSelectTriggerLabel } from './MultiSelectTriggerLabel';

interface Props {
    readonly label: string;
    readonly labelStyle?: StyleProp<ViewStyle>;
    readonly triggerStyle?: StyleProp<ViewStyle>;
    readonly options: { value: string; label: string }[];
    readonly selectedValues: string[];
    readonly hasError: boolean;
    readonly theme: ExtendedTheme;
    readonly onPress: () => void;
}

const STYLES = StyleSheet.create({
    label: { fontSize: 14, marginBottom: 8 },
    trigger: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderWidth: 1,
        borderRadius: 8,
        paddingHorizontal: 16,
        paddingVertical: 14,
        minHeight: 56,
        marginBottom: 12,
    },
    triggerText: { fontSize: 16, flex: 1, marginRight: 8 },
});

export function MultiSelectTrigger({
    label,
    labelStyle,
    triggerStyle,
    options,
    selectedValues,
    hasError,
    theme,
    onPress,
}: Props): React.JSX.Element {
    const triggerLabel = MultiSelectTriggerLabel.resolve(selectedValues, options);
    const hasSelection = selectedValues.length > 0;

    return (
        <>
            {label ? (
                <Text style={[STYLES.label, labelStyle, { color: theme.colors.onSurfaceVariant }]}>{label}</Text>
            ) : null}
            <Pressable
                onPress={onPress}
                style={[
                    STYLES.trigger,
                    triggerStyle,
                    {
                        backgroundColor: theme.colors.surface,
                        borderColor: hasError ? theme.colors.error : theme.colors.outline,
                    },
                ]}
            >
                <Text
                    style={[
                        STYLES.triggerText,
                        { color: hasSelection ? theme.colors.primary : theme.colors.onSurfaceVariant },
                    ]}
                    numberOfLines={2}
                >
                    {triggerLabel}
                </Text>
                <Text style={{ color: theme.colors.onSurfaceVariant }}>▼</Text>
            </Pressable>
        </>
    );
}
