import type React from 'react';
import { StyleSheet } from 'react-native';
import { ButtonKind, Panel, PillButton, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { NoticeView } from '@/ViewModel/PatientSearch/Value/NoticeView';

interface Props {
    view: NoticeView;
    onAction?: () => void;
}

/** A secondary state inside the search page: nothing found, a failure or a missing model. */
export function PatientNoticePanel({ view, onAction }: Props): React.JSX.Element {
    return (
        <Panel style={STYLES.panel}>
            <Text style={STYLES.title} accessibilityRole="header">
                {view.title}
            </Text>
            <Text style={STYLES.body}>{view.body}</Text>
            {view.actionLabel === null || onAction === undefined ? null : (
                <PillButton label={view.actionLabel} kind={ButtonKind.Outline} isCompact onPress={onAction} />
            )}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    body: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    panel: { gap: 8 },
    title: { fontSize: 17, lineHeight: 23, fontWeight: '600', color: PaperInk.TEXT },
});
