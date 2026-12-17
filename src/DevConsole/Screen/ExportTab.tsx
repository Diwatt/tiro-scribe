import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { DevResetCard } from './DevResetCard';
import { EncounterExportCard } from './EncounterExportCard';

interface Props {
    onResetDone: () => void;
}

export const ExportTab = (props: Props): React.JSX.Element => (
    <View style={STYLES.tab}>
        <EncounterExportCard />
        <DevResetCard onResetDone={props.onResetDone} />
    </View>
);

const STYLES = StyleSheet.create({
    tab: {
        gap: 20,
    },
});
