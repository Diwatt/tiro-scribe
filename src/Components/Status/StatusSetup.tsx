import { Wrench } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Primitives';
import { Button, ProgressBar, useTheme } from 'react-native-paper';
import type { ExtendedTheme } from '@/theme/AppTheme';
import { Status } from './Status';
import { StatusState } from './StatusTypes';

interface StatusSetupProps {
    modelName?: string;
    downloadProgress?: number;
    downloadSize?: string;
    onPressAction?: () => void;
}

export function StatusSetup({
    modelName,
    downloadProgress,
    downloadSize,
    onPressAction,
}: StatusSetupProps): React.JSX.Element {
    const theme = useTheme<ExtendedTheme>();
    const statusColors = theme.colors.statusSetup;
    return (
        <Status
            title="AI Configuration"
            subtitle={modelName ? `Downloading model ${modelName}...` : undefined}
            icon={<Wrench size={24} color={statusColors.text} />}
            state={StatusState.Installer}
        >
            {downloadProgress !== undefined && (
                <View style={STYLES.progressContainer}>
                    <View style={STYLES.rowBetween}>
                        <Text style={[STYLES.progressLabel, { color: statusColors.text }]}>{downloadProgress}%</Text>
                        {Boolean(downloadSize) && (
                            <Text style={[STYLES.progressLabel, { color: statusColors.text }]}>{downloadSize}</Text>
                        )}
                    </View>
                    <ProgressBar
                        progress={downloadProgress / 100}
                        color={statusColors.accent}
                        style={[STYLES.progressBar, { backgroundColor: 'rgba(255,255,255, 0.5)' }]}
                    />
                </View>
            )}
            <View style={STYLES.actionRow}>
                <Button mode="text" textColor={statusColors.text} compact onPress={onPressAction}>
                    Pause
                </Button>
            </View>
        </Status>
    );
}

const STYLES = StyleSheet.create({
    progressContainer: {
        marginTop: 8,
    },
    rowBetween: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 4,
    },
    progressLabel: {
        fontSize: 12,
        fontWeight: 'bold',
        opacity: 0.7,
    },
    progressBar: {
        height: 6,
        borderRadius: 3,
    },
    actionRow: {
        marginTop: 16,
        alignItems: 'flex-start',
    },
});
