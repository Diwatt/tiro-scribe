import type React from 'react';
import { StyleSheet } from 'react-native';
import { Panel, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { SubjectPreparationView } from '@/ViewModel/SubjectSearch/Value/SubjectPreparationView';

interface Props {
    reading: SubjectPreparationView;
}

/** Partial readiness notice: how many encounters are ready and that the rest
 * will follow while charging, without blocking the ready ones. */
export function SubjectPreparationNotice({ reading }: Props): React.JSX.Element {
    return (
        <Panel isTonal style={STYLES.panel}>
            <Text style={STYLES.title}>{reading.title}</Text>
            <Text style={STYLES.body}>{reading.body}</Text>
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    body: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED },
    panel: { borderRadius: 18, gap: 4 },
    title: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
});
