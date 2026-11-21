import { CircleCheck, CircleX, LoaderCircle, Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import { ThemedIcon } from '@/Components';
import type { ExtendedTheme } from '@/theme/AppTheme';
import type { ScenarioReport } from '../Data/ScenarioReport';
import type { E2eScenario } from '../E2e/E2eScenario';
import { E2eScenarioButton } from './E2eScenarioButton';

const PlayButtonIcon = ThemedIcon.create({ icon: Play, size: 18, colorToken: 'onPrimary' });

interface Props {
    readonly isRunning: boolean;
    readonly runningScenario: E2eScenario | null;
    readonly reports: readonly ScenarioReport[];
    readonly onRun: (scenario: E2eScenario) => void;
}

export const E2eScenarioCard = ({ isRunning, runningScenario, reports, onRun }: Props): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();

    const renderReport = (report: ScenarioReport): React.JSX.Element => {
        const ReportIcon = report.isPassed ? CircleCheck : CircleX;
        const color = report.isPassed ? theme.colors.primary : theme.colors.error;

        return (
            <View key={report.scenario} style={STYLES.reportRow}>
                <ReportIcon color={color} size={18} />
                <View style={STYLES.reportContent}>
                    <Text variant="bodyMedium" style={{ color }}>
                        {report.scenario} — {report.isPassed ? 'PASS' : 'FAIL'}
                    </Text>
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                        {report.detail}
                    </Text>
                    {report.runDirectoryPath.length > 0 && (
                        <Text variant="bodySmall" style={{ color: theme.colors.outline }}>
                            {report.runDirectoryPath}
                        </Text>
                    )}
                </View>
            </View>
        );
    };

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    E2E scenarios (synthetic microphone, extract w03)
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Requires podcast_extract_w03.wav and e2e-reference/e2e_reference_w03.json pushed to Documents.
                    Each run writes Documents/e2e/&lt;run-id&gt;/.
                </Text>
                <View style={STYLES.buttonColumn}>
                    {E2eScenarioButton.ALL.map((button) => (
                        <Button
                            key={button.scenario}
                            mode="outlined"
                            onPress={() => onRun(button.scenario)}
                            loading={isRunning && runningScenario === button.scenario}
                            disabled={isRunning}
                            icon={PlayButtonIcon}
                        >
                            {button.label}
                        </Button>
                    ))}
                </View>
                {isRunning && (
                    <View style={STYLES.runningRow}>
                        <LoaderCircle color={theme.colors.primary} size={18} />
                        <Text variant="bodySmall" style={{ color: theme.colors.primary }}>
                            running {runningScenario ?? ''} — completes when the pipeline is idle
                        </Text>
                    </View>
                )}
                <View style={STYLES.reportList}>{reports.map(renderReport)}</View>
            </Card.Content>
        </Card>
    );
};

const STYLES = StyleSheet.create({
    buttonColumn: {
        gap: 8,
    },
    reportContent: {
        flex: 1,
        gap: 2,
    },
    reportList: {
        gap: 12,
        marginTop: 12,
    },
    reportRow: {
        flexDirection: 'row',
        gap: 10,
    },
    runningRow: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
        marginTop: 12,
    },
});
