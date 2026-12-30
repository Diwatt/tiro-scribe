import type React from 'react';
import { StyleSheet } from 'react-native';
import { Panel, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { ScenarioProgressView } from '@/ViewModel/Scenario/Value/ScenarioProgressView';

interface Props {
    reading: ScenarioProgressView;
}

/** Live progress of the scenario ingestion: the session being encrypted and the elapsed time. */
export function ScenarioProgressCard({ reading }: Props): React.JSX.Element {
    return (
        <Panel isTonal style={STYLES.panel}>
            <Text style={STYLES.title}>{reading.sessionLabel}</Text>
            <Text style={STYLES.line}>{reading.elapsedLabel}</Text>
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    line: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED },
    panel: { borderRadius: 18, gap: 4 },
    title: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
});
