import type React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { NavigationBar, Panel, PillButton, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { SubjectNoticeKind } from '@/ViewModel/SubjectSearch/Value/SubjectNoticeKind';
import type { SubjectNoticeView } from '@/ViewModel/SubjectSearch/Value/SubjectNoticeView';

interface Props {
    view: SubjectNoticeView;
    onBack?: () => void;
    onPrimaryAction?: () => void;
}

/** Secondary states of the subject search: preparation, nothing found, a
 * single encounter, a failure or an unavailable embedding model. */
export function SubjectNoticeScreen({ view, onBack, onPrimaryAction }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const actionLabel = view.actionLabel;

    return (
        <ScreenFrame
            footer={
                actionLabel !== null && onPrimaryAction !== undefined ? (
                    <PillButton label={actionLabel} onPress={onPrimaryAction} />
                ) : undefined
            }
        >
            <NavigationBar backLabel={LL.shell.back()} onBack={onBack} />
            <Panel style={STYLES.panel}>
                {view.noticeKind === SubjectNoticeKind.Preparing ? (
                    <View style={STYLES.spinner}>
                        <ActivityIndicator size="small" color={PaperInk.PROGRESS} />
                    </View>
                ) : null}
                <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                    {view.title}
                </Text>
                <Text style={STYLES.body}>{view.body}</Text>
                {view.privacyNote === null ? null : <Text style={STYLES.note}>{view.privacyNote}</Text>}
            </Panel>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    body: { fontSize: 15, lineHeight: 22, color: PaperInk.TEXT_READING },
    note: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_SOFT },
    panel: { borderRadius: 22, gap: 8 },
    spinner: { alignSelf: 'flex-start' },
    title: { fontWeight: '800' },
});
