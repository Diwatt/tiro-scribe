import type React from 'react';
import { StyleSheet } from 'react-native';
import { Panel, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { ScenarioProgressReading } from '@/ViewData/Scenario';

interface Props {
    reading: ScenarioProgressReading;
}

/** Live progress of the scenario ingestion: the session in flight, the pipeline step and the elapsed time. */
export function ScenarioProgressCard({ reading }: Props): React.JSX.Element {
    return (
        <Panel isTonal style={STYLES.panel}>
            <Text style={STYLES.title}>{reading.sessionLabel}</Text>
            {reading.stepLabel === null ? null : <Text style={STYLES.line}>{reading.stepLabel}</Text>}
            <Text style={STYLES.line}>{reading.elapsedLabel}</Text>
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    line: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED },
    panel: { borderRadius: 18, gap: 4 },
    title: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
});
