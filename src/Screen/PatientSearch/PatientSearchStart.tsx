import type React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, SectionLabel, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { StartView } from '@/ViewModel/PatientSearch/Value/StartView';
import { PatientThemeList } from './PatientThemeList';

interface Props {
    view: StartView;
    synthesis?: ReactNode;
    onPickSuggestion?: (suggestion: string) => void;
}

/** Before any search: three neutral suggestions, the synthesis offer, the recurring themes and the on-device note. */
export function PatientSearchStart({ view, synthesis, onPickSuggestion }: Props): React.JSX.Element {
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
            {synthesis}
            {view.themeSection === null ? null : (
                <PatientThemeList view={view.themeSection} onPick={onPickSuggestion} />
            )}
            <Text style={STYLES.note}>{view.privacyNote}</Text>
        </>
    );
}

const STYLES = StyleSheet.create({
    note: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
