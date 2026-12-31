import type React from 'react';
import { StyleSheet } from 'react-native';
import { ButtonKind, Panel, PillButton, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { NoticeView } from '@/ViewModel/PatientSearch/Value/NoticeView';

interface Props {
    view: NoticeView;
    onAction?: () => void;
    onStartFromSummaries?: () => void;
}

/** A secondary state inside the search page: nothing found, a failure or a missing model. */
export function PatientNoticePanel({ view, onAction, onStartFromSummaries }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isSummaryOffered = onStartFromSummaries !== undefined;

    return (
        <Panel style={STYLES.panel}>
            <Text style={STYLES.title} accessibilityRole="header">
                {view.title}
            </Text>
            <Text style={STYLES.body}>
                {isSummaryOffered ? `${view.body} ${LL.synthesis.emptyHint()}` : view.body}
            </Text>
            {view.actionLabel === null || onAction === undefined ? null : (
                <PillButton label={view.actionLabel} kind={ButtonKind.Outline} isCompact onPress={onAction} />
            )}
            {isSummaryOffered ? (
                <PillButton
                    label={LL.synthesis.startFromSummaries()}
                    kind={ButtonKind.Outline}
                    isCompact
                    onPress={onStartFromSummaries}
                />
            ) : null}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    body: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    panel: { gap: 8 },
    title: { fontSize: 17, lineHeight: 23, fontWeight: '600', color: PaperInk.TEXT },
});
