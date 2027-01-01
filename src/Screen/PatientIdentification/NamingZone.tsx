import { RefreshCw } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import { ProposalList } from './ProposalList';

interface Props {
    pseudonym: string;
    proposals: readonly string[];
    isGenerating: boolean;
    selectedProposal: string | null;
    freeName: string;
    isBusy: boolean;
    onSelectProposal?: (name: string) => void;
    onFreeNameChange?: (value: string) => void;
    onRegenerateNames?: () => void;
}

/** A symbolic name for a new subject: the suggestions when there are some, and always the free field. */
export function NamingZone(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const hasList = props.isGenerating || props.proposals.length > 0;
    const fieldLabel = hasList ? LL.patientIdentification.freeNameLabel() : LL.patientIdentification.freeNameAlone();

    return (
        <View style={STYLES.section}>
            <View style={STYLES.heading}>
                <Text style={STYLES.title} accessibilityRole="header">
                    {LL.patientIdentification.nameTitle()}
                </Text>
                <Text style={STYLES.hint}>{LL.patientIdentification.nameHint({ name: props.pseudonym })}</Text>
            </View>
            {hasList ? (
                <ProposalList
                    isGenerating={props.isGenerating}
                    proposals={props.proposals}
                    selectedProposal={props.selectedProposal}
                    onSelectProposal={props.onSelectProposal}
                />
            ) : null}
            {props.isGenerating ? null : (
                <Pressable
                    onPress={props.onRegenerateNames}
                    disabled={props.isBusy}
                    accessibilityRole="button"
                    style={STYLES.refresh}
                >
                    <RefreshCw size={17} color={PaperInk.TEXT} strokeWidth={2.2} />
                    <Text style={STYLES.refreshLabel}>{LL.patientIdentification.regenerate()}</Text>
                </Pressable>
            )}
            <View style={STYLES.field}>
                <Text style={STYLES.fieldLabel}>{fieldLabel}</Text>
                <TextInput
                    value={props.freeName}
                    onChangeText={props.onFreeNameChange}
                    placeholder={LL.patientIdentification.freeNamePlaceholder()}
                    placeholderTextColor={PaperInk.TEXT_MUTED}
                    accessibilityLabel={fieldLabel}
                    maxLength={60}
                    style={Typeface.resolve(STYLES.input)}
                />
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    field: { gap: 6 },
    fieldLabel: { paddingHorizontal: 4, fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
    heading: { gap: 2, paddingHorizontal: 4 },
    hint: { fontSize: 14, color: PaperInk.TEXT_MUTED },
    input: {
        minHeight: 48,
        paddingHorizontal: 14,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: PaperInk.LINE_STRONG,
        backgroundColor: PaperInk.CARD,
        fontSize: 16,
        color: PaperInk.TEXT,
    },
    refresh: {
        alignSelf: 'flex-start',
        minHeight: Metric.TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 4,
    },
    refreshLabel: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    section: { gap: 10 },
    title: { fontSize: 20, fontWeight: '700', color: PaperInk.TEXT },
});
