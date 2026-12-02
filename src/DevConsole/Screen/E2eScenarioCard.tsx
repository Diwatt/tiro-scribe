import { CircleCheck, CircleX, LoaderCircle, Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { ScenarioReport } from '../Data/ScenarioReport';
import type { E2eScenario } from '../E2e/E2eScenario';
import { E2eScenarioButton } from './E2eScenarioButton';

interface Props {
    readonly isRunning: boolean;
    readonly runningScenario: E2eScenario | null;
    readonly reports: readonly ScenarioReport[];
    readonly onRun: (scenario: E2eScenario) => void;
}

export const E2eScenarioCard = ({ isRunning, runningScenario, reports, onRun }: Props): React.JSX.Element => {
    const renderReport = (report: ScenarioReport): React.JSX.Element => {
        const ReportIcon = report.isPassed ? CircleCheck : CircleX;
        const color = report.isPassed ? PaperInk.PROGRESS_INK : PaperInk.DANGER_INK;

        return (
            <View key={report.scenario} style={STYLES.reportRow}>
                <ReportIcon color={color} size={18} strokeWidth={2.2} />
                <View style={STYLES.reportContent}>
                    <Text style={[STYLES.reportTitle, { color }]}>
                        {report.scenario} — {report.isPassed ? 'PASS' : 'FAIL'}
                    </Text>
                    <Text style={TypeScale.CAPTION}>{report.detail}</Text>
                    {report.runDirectoryPath.length > 0 && <Text style={STYLES.path}>{report.runDirectoryPath}</Text>}
                </View>
            </View>
        );
    };

    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>E2E scenarios (synthetic microphone, extract w03)</Text>
            <Text style={TypeScale.CAPTION}>
                Requires podcast_extract_w03.wav and e2e-reference/e2e_reference_w03.json pushed to Documents.
                Each run writes Documents/e2e/&lt;run-id&gt;/.
            </Text>
            <View style={STYLES.buttonColumn}>
                {E2eScenarioButton.ALL.map((button) => (
                    <PillButton
                        key={button.scenario}
                        label={button.label}
                        kind={ButtonKind.Tonal}
                        onPress={() => onRun(button.scenario)}
                        icon={isRunning && runningScenario === button.scenario ? LoaderCircle : Play}
                        isDisabled={isRunning}
                        height={44}
                    />
                ))}
            </View>
            {isRunning ? (
                <Notice
                    text={`running ${runningScenario ?? ''} — completes when the pipeline is idle`}
                    icon={LoaderCircle}
                    tone={Tone.Pending}
                />
            ) : null}
            <View style={STYLES.reportList}>{reports.map(renderReport)}</View>
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    buttonColumn: {
        gap: 8,
    },
    path: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.TEXT_SOFT,
        fontVariant: ['tabular-nums'],
    },
    reportContent: {
        flex: 1,
        gap: 2,
    },
    reportList: {
        gap: 12,
    },
    reportRow: {
        flexDirection: 'row',
        gap: 10,
    },
    reportTitle: {
        fontSize: 15,
        fontWeight: '600',
    },
});
