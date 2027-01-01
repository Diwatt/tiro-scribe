import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GroupedList, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    isGenerating: boolean;
    proposals: readonly string[];
    selectedProposal: string | null;
    onSelectProposal?: (name: string) => void;
}

const PLACEHOLDER_WIDTHS = [130, 160, 112] as const;

/** The suggested names as radio rows; three grey rows while they are being written. */
export function ProposalList(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    if (props.isGenerating) {
        return (
            <>
                <GroupedList>
                    {PLACEHOLDER_WIDTHS.map((width) => (
                        <View key={width} style={STYLES.row}>
                            <View style={[STYLES.radio, STYLES.radioWaiting]} />
                            <View style={[STYLES.placeholder, { width }]} />
                        </View>
                    ))}
                </GroupedList>
                <Text style={STYLES.status} accessibilityLiveRegion="polite">
                    {LL.patientIdentification.namesLoading()}
                </Text>
            </>
        );
    }

    return (
        <GroupedList>
            {props.proposals.map((name) => {
                const isSelected = name === props.selectedProposal;

                return (
                    <Pressable
                        key={name}
                        onPress={() => props.onSelectProposal?.(name)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isSelected }}
                        style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
                    >
                        <View style={[STYLES.radio, isSelected && STYLES.radioSelected]} />
                        <Text style={[STYLES.name, isSelected && STYLES.nameSelected]}>{name}</Text>
                    </Pressable>
                );
            })}
        </GroupedList>
    );
}

const STYLES = StyleSheet.create({
    name: { flex: 1, fontSize: 16, color: PaperInk.TEXT },
    nameSelected: { fontWeight: '600' },
    placeholder: { height: 12, borderRadius: 6, backgroundColor: PaperInk.TRACK },
    pressed: { backgroundColor: PaperInk.PAPER },
    radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: PaperInk.CHEVRON_SOFT },
    radioSelected: { borderWidth: 7, borderColor: PaperInk.INK },
    radioWaiting: { borderColor: PaperInk.TRACK },
    row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
    status: { paddingHorizontal: 4, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
});
