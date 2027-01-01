import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TranscriptionTile } from './TranscriptionTile';
import { WaitingTile } from './WaitingTile';

interface Props {
    nbWaiting: number;
    isCharging: boolean;
    runningPercent: number | null;
    runningTitle: string | null;
    runningDetail: string | null;
    onOpenRunning: () => void;
    onOpenQueue: () => void;
}

/** The running encounter and the waiting ones: each tile opens its own screen. */
export function QueuePanel({
    nbWaiting,
    isCharging,
    runningPercent,
    runningTitle,
    runningDetail,
    onOpenRunning,
    onOpenQueue,
}: Props): React.JSX.Element | null {
    const { LL } = useLocalization();

    if (runningPercent === null && nbWaiting === 0) {
        return null;
    }

    return (
        <View style={STYLES.section}>
            <Text style={STYLES.title} accessibilityRole="header">
                {LL.homeScreen.toTranscribe()}
            </Text>
            <View style={STYLES.tiles}>
                <TranscriptionTile
                    runningPercent={runningPercent}
                    runningTitle={runningTitle}
                    runningDetail={runningDetail}
                    onOpen={onOpenRunning}
                />
                <WaitingTile nbWaiting={nbWaiting} isCharging={isCharging} onOpen={onOpenQueue} />
                {runningPercent === null || nbWaiting === 0 ? <View style={STYLES.spacer} /> : null}
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    section: { gap: 10 },
    spacer: { flex: 1 },
    tiles: { flexDirection: 'row', gap: 12 },
    title: { paddingHorizontal: 4, fontSize: 20, fontWeight: '800', color: PaperInk.TEXT },
});
