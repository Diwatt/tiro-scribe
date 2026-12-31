import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { TypeScale } from '@/theme/TypeScale';
import type { StartView } from '@/ViewModel/PatientSearch/Value/StartView';

interface Props {
    view: StartView;
}

/** The heading shown before the first search. */
export function PatientSearchHeading({ view }: Props): React.JSX.Element {
    return (
        <View style={STYLES.heading}>
            <Text style={TypeScale.TITLE} accessibilityRole="header">
                {view.title}
            </Text>
            <Text style={TypeScale.CAPTION}>{view.subtitle}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    heading: { gap: 2, paddingHorizontal: 4 },
});
