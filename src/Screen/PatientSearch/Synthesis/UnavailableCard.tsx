import type React from 'react';
import { StyleSheet } from 'react-native';
import { ButtonKind, Panel, PillButton, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { UnavailableView } from '@/ViewModel/PatientSearch/Synthesis/Value/UnavailableView';

interface Props {
    view: UnavailableView;
    onAction?: () => void;
}

/** One sentence in place of the synthesis; the search stays whole. */
export function UnavailableCard({ view, onAction }: Props): React.JSX.Element {
    return (
        <Panel isTonal style={STYLES.card}>
            <Text style={STYLES.sentence}>{view.sentence}</Text>
            {view.actionLabel === null ? null : (
                <PillButton label={view.actionLabel} kind={ButtonKind.Outline} isCompact onPress={onAction} />
            )}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    card: { gap: 12 },
    sentence: { fontSize: 15, lineHeight: 21, color: PaperInk.TEXT },
});
