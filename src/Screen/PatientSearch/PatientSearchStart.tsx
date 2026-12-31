import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, SectionLabel, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { StartView } from '@/ViewModel/PatientSearch/Value/StartView';

interface Props {
    view: StartView;
    onPickSuggestion?: (suggestion: string) => void;
}

/** Before any search: three neutral suggestions and the on-device note. */
export function PatientSearchStart({ view, onPickSuggestion }: Props): React.JSX.Element {
    return (
        <>
            <SectionLabel label={view.suggestionsLabel} />
            <View style={STYLES.suggestions}>
                {view.suggestions.map((suggestion) => (
                    <PillButton
                        key={suggestion}
                        label={suggestion}
                        kind={ButtonKind.Outline}
                        isCompact
                        onPress={() => onPickSuggestion?.(suggestion)}
                    />
                ))}
            </View>
            <Text style={STYLES.note}>{view.privacyNote}</Text>
        </>
    );
}

const STYLES = StyleSheet.create({
    note: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
