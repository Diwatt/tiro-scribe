import { FileAudio, Lock } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, GroupedList, IconTile, ListRow, PillButton, Text } from '@/Components/Kit';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { ScannedAudioFile } from '../Value/ScannedAudioFile';

interface Props {
    readonly files: readonly ScannedAudioFile[];
    readonly isLoading: boolean;
    readonly onSeedEncounter: (encryptedPath: string, durationMs: number) => void;
    readonly onEncryptFile: (filePath: string) => void;
}

export const ScannedAudioFilesCard = ({ files, isLoading, onSeedEncounter, onEncryptFile }: Props): React.JSX.Element => {
    const renderFileRow = (scannedAudioFile: ScannedAudioFile): React.JSX.Element => {
        const handleSeedEncounter = (): void => {
            onSeedEncounter(scannedAudioFile.encryptedPath ?? '', scannedAudioFile.durationMs ?? 0);
        };
        const handleEncryptFile = (): void => {
            onEncryptFile(scannedAudioFile.path);
        };
        const fileActions = scannedAudioFile.isEncrypted() ? (
            <View style={STYLES.row}>
                <PillButton
                    label="Seed"
                    kind={ButtonKind.Outline}
                    onPress={handleSeedEncounter}
                    isDisabled={isLoading || scannedAudioFile.durationMs == null}
                    isCompact
                />
                <Lock size={20} color={PaperInk.PRIVACY_INK} strokeWidth={2.2} />
            </View>
        ) : (
            <PillButton
                label="Encrypt"
                kind={ButtonKind.Outline}
                onPress={handleEncryptFile}
                isDisabled={isLoading}
                isCompact
            />
        );

        return (
            <ListRow
                key={scannedAudioFile.path}
                title={scannedAudioFile.name}
                detail={`${scannedAudioFile.sizeBytes} bytes`}
                leading={<IconTile icon={FileAudio} tone={scannedAudioFile.isEncrypted() ? Tone.Privacy : Tone.Neutral} />}
                trailing={fileActions}
            />
        );
    };

    return (
        <View style={STYLES.card}>
            <Text style={[TypeScale.HEADLINE, STYLES.title]}>Audio files ({files.length})</Text>
            <GroupedList>{files.map(renderFileRow)}</GroupedList>
        </View>
    );
};

const STYLES = StyleSheet.create({
    card: {
        flex: 1,
        gap: 8,
    },
    row: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
    },
    title: {
        paddingHorizontal: 4,
    },
});
