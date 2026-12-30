import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { NavigationBar, ScreenFrame, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import type { SubjectEvolutionView } from '@/ViewModel/SubjectSearch/Value/SubjectEvolutionView';
import type { SubjectPassageView } from '@/ViewModel/SubjectSearch/Value/SubjectPassageView';
import type { SubjectPreparationView } from '@/ViewModel/SubjectSearch/Value/SubjectPreparationView';
import { SubjectEvolutionRow } from './SubjectEvolutionRow';
import { SubjectPreparationNotice } from './SubjectPreparationNotice';

interface Props {
    view: SubjectEvolutionView;
    preparation?: SubjectPreparationView | null;
    onOpenPassage?: (passage: SubjectPassageView) => void;
    onOpenEncounterPassages?: (encounterId: string) => void;
    onBack?: () => void;
}

/** Chronological evolution (G6): every encounter of the subject, present rows
 * with their closest passage and explicit absent rows, never hidden. */
export function SubjectEvolutionScreen(props: Props): React.JSX.Element {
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
                <SubjectPreparationNotice reading={props.preparation} />
            )}
            <SectionLabel label={props.view.sectionLabel} />
            <View style={STYLES.rows}>
                {props.view.entries.map((entry) => (
                    <SubjectEvolutionRow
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
