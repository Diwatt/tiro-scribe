import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, NavigationBar, PillButton, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { type SubjectPassageReading, SubjectPassagesView, type SubjectPreparationReading } from '@/ViewData';
import { SubjectPassageCard } from './SubjectPassageCard';
import { SubjectPreparationNotice } from './SubjectPreparationNotice';

interface Props {
    view: SubjectPassagesView;
    isExpanded?: boolean;
    preparation?: SubjectPreparationReading | null;
    onToggleExpanded?: () => void;
    onOpenPassage?: (passage: SubjectPassageReading) => void;
    onOpenEvolution?: () => void;
    onBack?: () => void;
}

/** Passage answer (G5): the question bubble, the code-counted summary, the
 * dated passage cards and the link to the chronological evolution. */
export function SubjectPassagesScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isExpanded = props.isExpanded === true;
    const visiblePassages = isExpanded
        ? props.view.passages
        : props.view.passages.slice(0, SubjectPassagesView.VISIBLE_PASSAGE_COUNT);
    const remainingLabel = props.view.remainingLabel;

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.subjectSearch.title()} onBack={props.onBack} />
            <View style={STYLES.bubbleRow}>
                <View style={STYLES.bubble}>
                    <Text style={STYLES.bubbleText}>{props.view.question}</Text>
                </View>
            </View>
            <View style={STYLES.heading}>
                <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                    {props.view.summary}
                </Text>
                {props.view.periodLabel === null ? null : (
                    <Text style={TypeScale.CAPTION}>{props.view.periodLabel}</Text>
                )}
                <Text style={TypeScale.CAPTION}>{props.view.intro}</Text>
            </View>
            {props.preparation === null || props.preparation === undefined ? null : (
                <SubjectPreparationNotice reading={props.preparation} />
            )}
            {visiblePassages.map((passage) => (
                <SubjectPassageCard key={passage.chunkId} passage={passage} onOpen={props.onOpenPassage} />
            ))}
            {remainingLabel !== null && !isExpanded ? (
                <PillButton label={remainingLabel} kind={ButtonKind.Outline} onPress={props.onToggleExpanded} />
            ) : null}
            <PillButton label={props.view.evolutionLabel} kind={ButtonKind.Outline} onPress={props.onOpenEvolution} />
            <Text style={STYLES.note}>{props.view.privacyNote}</Text>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    bubble: {
        maxWidth: '86%',
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 18,
        backgroundColor: PaperInk.CHIP,
    },
    bubbleRow: { flexDirection: 'row', justifyContent: 'flex-end' },
    bubbleText: { fontSize: 15, lineHeight: 21, color: PaperInk.TEXT },
    heading: { gap: 4, paddingHorizontal: 4 },
    note: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_SOFT, paddingHorizontal: 4 },
    title: { fontWeight: '800' },
});
