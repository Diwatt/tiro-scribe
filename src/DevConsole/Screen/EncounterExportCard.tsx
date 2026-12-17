import { observer } from '@legendapp/state/react';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, Text } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { EncounterExportState } from '../State/EncounterExportState';

interface Props {
    selectedEncounterUuid?: string | null;
}

export const EncounterExportCard = observer(function EncounterExportCard(props: Props): React.JSX.Element {
    const encounterExport = Container.get(EncounterExportState);
    const state = encounterExport.state$.get();

    return (
        <View style={STYLES.card}>
            <Text style={[TypeScale.HEADLINE, STYLES.title]}>Encounter export</Text>
            <Text style={STYLES.detail}>
                Phrase map and native speech-track statements, written as JSON under Documents/exports for a debug pull.
            </Text>
            <View style={STYLES.actions}>
                {props.selectedEncounterUuid != null && (
                    <PillButton
                        label="Export selected"
                        kind={ButtonKind.Primary}
                        onPress={() => {
                            encounterExport.exportEncounter(props.selectedEncounterUuid as string).catch(() => undefined);
                        }}
                        isDisabled={state.isLoading}
                        isCompact
                    />
                )}
                <PillButton
                    label="Latest"
                    kind={ButtonKind.Outline}
                    onPress={() => {
                        encounterExport.exportLatest().catch(() => undefined);
                    }}
                    isDisabled={state.isLoading}
                    isCompact
                />
                <PillButton
                    label="All"
                    kind={ButtonKind.Outline}
                    onPress={() => {
                        encounterExport.exportAll().catch(() => undefined);
                    }}
                    isDisabled={state.isLoading}
                    isCompact
                />
            </View>
            {state.lastResult != null && <Text style={STYLES.detail}>{state.lastResult.getSummary()}</Text>}
            {state.error != null && <Text style={[STYLES.detail, STYLES.error]}>{state.error}</Text>}
        </View>
    );
});

const STYLES = StyleSheet.create({
    actions: {
        flexDirection: 'row',
        gap: 8,
    },
    card: {
        flex: 1,
        gap: 8,
    },
    detail: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.TEXT_SOFT,
    },
    error: {
        color: PaperInk.DANGER,
    },
    title: {
        paddingHorizontal: 4,
    },
});
