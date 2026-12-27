import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PaperInk } from '@/theme/PaperInk';
import { Text } from '../Primitives/Text';

interface Props {
    options: readonly string[];
    selectedIndex: number;
    onChange?: (index: number) => void;
    label: string;
    badges?: ReadonlyArray<string | null>;
}

/** iOS-style segmented control on a chip-colored track. */
export function SegmentedControl({ options, selectedIndex, onChange, label, badges }: Props): React.JSX.Element {
    return (
        <View style={STYLES.track} accessibilityRole="radiogroup" accessibilityLabel={label}>
            {options.map((option, index) => {
                const isSelected = index === selectedIndex;
                const badge = badges?.[index];

                return (
                    <Pressable
                        key={option}
                        onPress={() => onChange?.(index)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isSelected }}
                        style={[STYLES.segment, isSelected && STYLES.selected]}
                    >
                        <Text style={[STYLES.label, isSelected && STYLES.selectedLabel]} numberOfLines={1}>
                            {option}
                        </Text>
                        {badge ? <Text style={STYLES.badge}>{badge}</Text> : null}
                    </Pressable>
                );
            })}
        </View>
    );
}

const STYLES = StyleSheet.create({
    badge: {
        minWidth: 18,
        height: 18,
        paddingHorizontal: 5,
        borderRadius: 9,
        overflow: 'hidden',
        backgroundColor: PaperInk.OCHRE,
        color: PaperInk.CARD,
        fontSize: 11,
        fontWeight: '700',
        lineHeight: 18,
        textAlign: 'center',
    },
    label: { fontSize: 14, fontWeight: '500', color: PaperInk.TEXT_MUTED },
    segment: {
        flex: 1,
        minHeight: 36,
        borderRadius: 10,
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    selected: {
        backgroundColor: PaperInk.CARD,
        shadowColor: PaperInk.INK,
        shadowOpacity: 0.08,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    selectedLabel: { fontWeight: '600', color: PaperInk.TEXT },
    track: { flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: PaperInk.CHIP },
});
