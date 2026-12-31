import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { NavigationBar, ScreenFrame, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import type { EvolutionView } from '@/ViewModel/PatientSearch/Value/EvolutionView';
import type { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';
import type { PreparationView } from '@/ViewModel/PatientSearch/Value/PreparationView';
import { PatientEvolutionRow } from './PatientEvolutionRow';
import { PatientPreparationNotice } from './PatientPreparationNotice';

interface Props {
    view: EvolutionView;
    preparation?: PreparationView | null;
    onOpenPassage?: (passage: PassageView) => void;
    onOpenEncounterPassages?: (encounterId: string) => void;
    onBack?: () => void;
}

/** Chronological evolution (G6): every encounter of the subject, present rows
 * with their closest passage and explicit absent rows, never hidden. */
export function PatientEvolutionScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.shell.back()} onBack={props.onBack} />
            <View style={STYLES.heading}>
                <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                    {props.view.title}
                </Text>
                {props.view.firstLastLabel === null ? null : (
                    <Text style={TypeScale.CAPTION}>{props.view.firstLastLabel}</Text>
                )}
            </View>
            {props.preparation === null || props.preparation === undefined ? null : (
                <PatientPreparationNotice view={props.preparation} />
            )}
            <SectionLabel label={props.view.sectionLabel} />
            <View style={STYLES.rows}>
                {props.view.entries.map((entry) => (
                    <PatientEvolutionRow
                        key={entry.id}
                        entry={entry}
                        onOpenPassage={props.onOpenPassage}
                        onSeePassages={props.onOpenEncounterPassages}
                    />
                ))}
            </View>
            <Text style={STYLES.note}>{props.view.privacyNote}</Text>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    heading: { gap: 4, paddingHorizontal: 4 },
    note: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_SOFT, paddingHorizontal: 4 },
    rows: { gap: 10 },
    title: { fontWeight: '800' },
});
