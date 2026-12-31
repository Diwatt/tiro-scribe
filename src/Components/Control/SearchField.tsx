import { Search, X } from 'lucide-react-native';
import type React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';

interface Props {
    placeholder: string;
    value?: string;
    clearLabel?: string;
    isBusy?: boolean;
    isDisabled?: boolean;
    isLarge?: boolean;
    onChangeText?: (text: string) => void;
    onClear?: () => void;
    onSubmitEditing?: () => void;
}

/** Rounded search field on a chip-colored ground; the clear button shows once the field holds text. */
export function SearchField({
    placeholder,
    value,
    clearLabel,
    isBusy = false,
    isDisabled = false,
    isLarge = false,
    onChangeText,
    onClear,
    onSubmitEditing,
}: Props): React.JSX.Element {
    const isClearShown = onClear !== undefined && !isDisabled && value !== undefined && value !== '';

    return (
        <View style={[STYLES.field, isLarge && STYLES.large, isDisabled && STYLES.disabled]}>
            {isBusy ? (
                <ActivityIndicator size={17} color={PaperInk.PROGRESS} />
            ) : (
                <Search size={17} color={PaperInk.TEXT_MUTED} strokeWidth={2.4} />
            )}
            <TextInput
                value={value}
                onChangeText={onChangeText}
                placeholder={placeholder}
                placeholderTextColor={PaperInk.TEXT_MUTED}
                accessibilityLabel={placeholder}
                editable={!isDisabled}
                style={Typeface.resolve(STYLES.input)}
                returnKeyType="search"
                onSubmitEditing={onSubmitEditing}
            />
            {isClearShown ? (
                <Pressable
                    onPress={onClear}
                    accessibilityRole="button"
                    accessibilityLabel={clearLabel}
                    style={STYLES.clear}
                >
                    <X size={16} color={PaperInk.TEXT_MUTED} strokeWidth={2.4} />
                </Pressable>
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    clear: {
        width: Metric.TOUCH,
        height: Metric.TOUCH,
        marginRight: -12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    disabled: { opacity: 0.5 },
    field: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 42,
        paddingHorizontal: 12,
        borderRadius: Metric.RADIUS_SMALL,
        backgroundColor: PaperInk.CHIP,
    },
    input: { flex: 1, fontSize: 16, color: PaperInk.TEXT, paddingVertical: 8 },
    large: { minHeight: 48, borderRadius: 14 },
});
