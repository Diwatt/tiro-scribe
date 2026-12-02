import type React from 'react';
import { useCallback, useMemo, useState } from 'react';
import type { Control, FieldPath, FieldValues } from 'react-hook-form';
import { Controller } from 'react-hook-form';
import { Keyboard, type StyleProp, type ViewStyle } from 'react-native';
import { HelperText, useTheme } from 'react-native-paper';
import type { ExtendedTheme } from '../../theme/AppTheme';
import { MultiSelectSheet } from './MultiSelectSheet';
import { MultiSelectTrigger } from './MultiSelectTrigger';

export type MultiSelectOption = string | { value: string; label: string };

function normalizeOptions(options: readonly MultiSelectOption[]): { value: string; label: string }[] {
    return options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
}

export interface MultiSelectModalProps<T extends FieldValues> {
    control: Control<T>;
    name: FieldPath<T>;
    label: string;
    options: readonly MultiSelectOption[] | MultiSelectOption[];
    placeholder?: string;
    labelStyle?: StyleProp<ViewStyle>;
    triggerStyle?: StyleProp<ViewStyle>;
}

export function MultiSelectModal<T extends FieldValues>(props: MultiSelectModalProps<T>): React.JSX.Element {
    const { control, name, label, options, placeholder = 'Search…', labelStyle, triggerStyle } = props;
    const theme = useTheme<ExtendedTheme>();
    const normalized = useMemo(() => normalizeOptions(options), [options]);
    const [visible, setVisible] = useState(false);
    const [search, setSearch] = useState('');

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return q ? normalized.filter((o) => o.label.toLowerCase().includes(q)) : normalized;
    }, [normalized, search]);

    const open = useCallback(() => {
        Keyboard.dismiss();
        setSearch('');
        setVisible(true);
    }, []);
    const close = useCallback(() => setVisible(false), []);

    const renderMultiSelect = useCallback(
        (params: {
            field: { value: string[]; onChange: (value: string[]) => void };
            fieldState: { error?: { message?: string } };
        }) => {
            const selected = params.field.value ?? [];
            const errorMessage = params.fieldState.error?.message;

            return (
                <>
                    <MultiSelectTrigger
                        label={label}
                        labelStyle={labelStyle}
                        triggerStyle={triggerStyle}
                        options={normalized}
                        selectedValues={selected}
                        hasError={Boolean(params.fieldState.error)}
                        theme={theme}
                        onPress={open}
                    />
                    <MultiSelectSheet
                        isVisible={visible}
                        theme={theme}
                        placeholder={placeholder}
                        search={search}
                        onSearchChange={setSearch}
                        options={filtered}
                        selectedValues={selected}
                        onChange={params.field.onChange}
                        onClose={close}
                    />
                    {errorMessage ? (
                        <HelperText type="error" visible>
                            {errorMessage}
                        </HelperText>
                    ) : null}
                </>
            );
        },
        [
            close,
            filtered,
            label,
            labelStyle,
            normalized,
            open,
            placeholder,
            search,
            theme,
            triggerStyle,
            visible,
        ],
    );

    return <Controller name={name} control={control} render={renderMultiSelect} />;
}
