import type React from 'react';
import { useCallback } from 'react';
import { List } from 'react-native-paper';
import type { ExtendedTheme } from '../../theme/AppTheme';

interface Props {
    readonly option: { value: string; label: string };
    readonly selectedValues: string[];
    readonly onChange: (value: string[]) => void;
    readonly theme: ExtendedTheme;
}

export function MultiSelectOptionRow({ option, selectedValues, onChange, theme }: Props): React.JSX.Element {
    const isSelected = selectedValues.includes(option.value);

    const handlePress = useCallback(() => {
        onChange(
            isSelected ? selectedValues.filter((value) => value !== option.value) : [...selectedValues, option.value],
        );
    }, [isSelected, onChange, option.value, selectedValues]);

    const renderRight = useCallback(
        ({
            color: defaultColor,
            style,
        }: {
            color: string;
            style?: React.ComponentProps<typeof List.Icon>['style'];
        }) => {
            const iconColor = isSelected ? theme.colors.primary : defaultColor;
            return (
                <List.Icon
                    style={style}
                    icon={isSelected ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    color={iconColor}
                />
            );
        },
        [isSelected, theme.colors.primary],
    );

    return <List.Item title={option.label} onPress={handlePress} right={renderRight} />;
}
