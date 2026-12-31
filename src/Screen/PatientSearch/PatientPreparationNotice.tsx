import type React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { PreparationView } from '@/ViewModel/PatientSearch/Value/PreparationView';

interface Props {
    view: PreparationView;
}

/** The readiness of the search on one line under its field. */
export function PatientPreparationNotice({ view }: Props): React.JSX.Element {
    return (
        <View style={STYLES.line} accessibilityLiveRegion="polite">
            {view.isInProgress ? <ActivityIndicator size={16} color={PaperInk.PROGRESS} /> : null}
            <Text style={STYLES.label}>{view.label}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    label: { flex: 1, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
});
