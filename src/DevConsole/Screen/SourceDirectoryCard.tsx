import { FolderOpen, RefreshCw } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Panel, PillButton, RoundIconButton, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { TypeScale } from '@/theme/TypeScale';
import { DevConsoleField } from './DevConsoleField';

interface Props {
    readonly directory: string;
    readonly isLoading: boolean;
    readonly hasFiles: boolean;
    readonly onDirectoryChange: (directory: string) => void;
    readonly onScan: () => void;
    readonly onEncryptAll: () => void;
}

export const SourceDirectoryCard = ({
    directory,
    isLoading,
    hasFiles,
    onDirectoryChange,
    onScan,
    onEncryptAll,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Source Directory</Text>
            <DevConsoleField
                placeholder="/path/to/audio/files"
                value={directory}
                onChangeText={onDirectoryChange}
                trailing={<RoundIconButton icon={FolderOpen} label="Scan directory" onPress={onScan} />}
            />
            <View style={STYLES.buttonRow}>
                <View style={STYLES.buttonCell}>
                    <PillButton
                        kind={ButtonKind.Primary}
                        label="Scan"
                        onPress={onScan}
                        icon={RefreshCw}
                        isLoading={isLoading}
                        isDisabled={directory.length === 0}
                        height={Metric.PILL_IN_CARD_HEIGHT}
                    />
                </View>
                {hasFiles ? (
                    <View style={STYLES.buttonCell}>
                        <PillButton
                            label="Encrypt All"
                            kind={ButtonKind.Outline}
                            onPress={onEncryptAll}
                            isLoading={isLoading}
                            height={Metric.PILL_IN_CARD_HEIGHT}
                        />
                    </View>
                ) : null}
            </View>
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    buttonCell: {
        flex: 1,
    },
    buttonRow: {
        flexDirection: 'row',
        gap: 12,
    },
});
