import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
    Dimensions,
    Keyboard,
    type KeyboardEvent,
    Modal,
    Pressable,
    TextInput as RnTextInput,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';
import { Button } from 'react-native-paper';
import type { ExtendedTheme } from '../../theme/AppTheme';
import { MultiSelectOptionRow } from './MultiSelectOptionRow';

interface Props {
    readonly isVisible: boolean;
    readonly theme: ExtendedTheme;
    readonly placeholder: string;
    readonly search: string;
    readonly onSearchChange: (search: string) => void;
    readonly options: { value: string; label: string }[];
    readonly selectedValues: string[];
    readonly onChange: (value: string[]) => void;
    readonly onClose: () => void;
}

const STYLES = StyleSheet.create({
    modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
    modalContent: {
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        height: '80%',
        maxHeight: '80%',
        paddingBottom: 24,
    },
    listWrap: { flex: 1, minHeight: 200 },
    searchInput: {
        marginHorizontal: 16,
        marginTop: 16,
        marginBottom: 8,
        borderWidth: 1,
        borderRadius: 4,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 16,
    },
    list: { flex: 1, paddingBottom: 8 },
    doneButton: { marginHorizontal: 16, marginTop: 16 },
});

export function MultiSelectSheet({
    isVisible,
    theme,
    placeholder,
    search,
    onSearchChange,
    options,
    selectedValues,
    onChange,
    onClose,
}: Props): React.JSX.Element {
    const [keyboardHeight, setKeyboardHeight] = useState(0);

    useEffect(() => {
        const show = Keyboard.addListener('keyboardDidShow', (event: KeyboardEvent) => {
            setKeyboardHeight(event.endCoordinates.height);
        });
        const hide = Keyboard.addListener('keyboardDidHide', () => {
            setKeyboardHeight(0);
        });
        return () => {
            show.remove();
            hide.remove();
        };
    }, []);

    const handleContentPress = useCallback(() => undefined, []);

    return (
        <Modal visible={isVisible} transparent animationType="slide" onRequestClose={onClose}>
            <Pressable style={STYLES.modalBackdrop} onPress={onClose}>
                <Pressable
                    style={[
                        STYLES.modalContent,
                        {
                            backgroundColor: theme.colors.surface,
                            marginBottom: keyboardHeight,
                            ...(keyboardHeight > 0
                                ? { height: Dimensions.get('window').height - keyboardHeight - 56 }
                                : { maxHeight: '80%' }),
                        },
                    ]}
                    onPress={handleContentPress}
                >
                    <RnTextInput
                        placeholder={placeholder}
                        placeholderTextColor={theme.colors.onSurfaceVariant}
                        value={search}
                        onChangeText={onSearchChange}
                        showSoftInputOnFocus
                        style={[
                            STYLES.searchInput,
                            {
                                backgroundColor: theme.colors.surface,
                                borderColor: theme.colors.outline,
                                color: theme.colors.onSurface,
                            },
                        ]}
                    />
                    <View style={STYLES.listWrap}>
                        <ScrollView style={STYLES.list} keyboardShouldPersistTaps="handled">
                            {options.map((option) => (
                                <MultiSelectOptionRow
                                    key={option.value}
                                    option={option}
                                    selectedValues={selectedValues}
                                    onChange={onChange}
                                    theme={theme}
                                />
                            ))}
                        </ScrollView>
                    </View>
                    <Button mode="contained" onPress={onClose} style={STYLES.doneButton}>
                        Done
                    </Button>
                </Pressable>
            </Pressable>
        </Modal>
    );
}
