import { CircleCheck, CircleX, LoaderCircle, Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Tag, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { ToneColor } from '@/theme/ToneColor';
import { TypeScale } from '@/theme/TypeScale';
import type { E2eScenario } from '../E2e/E2eScenario';
import type { ScenarioReport } from '../Value/ScenarioReport';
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
        const tone = report.isPassed ? Tone.Progress : Tone.Danger;

        return (
            <View key={report.scenario} style={STYLES.reportRow}>
                <ReportIcon color={ToneColor.of(tone).foreground} size={18} strokeWidth={2.2} />
                <View style={STYLES.reportContent}>
                    <View style={STYLES.reportHeader}>
                        <Text style={STYLES.reportTitle}>{report.scenario}</Text>
                        <Tag label={report.isPassed ? 'PASS' : 'FAIL'} tone={tone} />
                    </View>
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
                Requires podcast_extract_w03.wav and e2e-reference/e2e_reference_w03.json pushed to Documents. Each run
                writes Documents/e2e/&lt;run-id&gt;/.
            </Text>
            <View style={STYLES.buttonColumn}>
                {E2eScenarioButton.ALL.map((button) => (
                    <PillButton
                        key={button.scenario}
                        label={button.label}
                        kind={ButtonKind.Outline}
                        onPress={() => onRun(button.scenario)}
                        icon={Play}
                        isLoading={isRunning && runningScenario === button.scenario}
                        isDisabled={isRunning}
                        height={Metric.PILL_IN_CARD_HEIGHT}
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
    reportHeader: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
        justifyContent: 'space-between',
    },
    reportTitle: {
        color: PaperInk.TEXT,
        flex: 1,
        fontSize: 15,
        fontWeight: '600',
    },
});
