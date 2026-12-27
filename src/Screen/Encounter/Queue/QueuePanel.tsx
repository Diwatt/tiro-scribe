import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { TranscriptionTile } from './TranscriptionTile';
import { WaitingTile } from './WaitingTile';

interface Props {
    nbWaiting: number;
    isCharging: boolean;
    runningPercent: number | null;
    runningTitle: string | null;
    runningDetail: string | null;
    onOpenQueue: () => void;
}

/** What waits for transcription: the running pass and the queued encounters. */
export function QueuePanel({
    nbWaiting,
    isCharging,
    runningPercent,
    runningTitle,
    runningDetail,
    onOpenQueue,
}: Props): React.JSX.Element | null {
    const { LL } = useLocalization();

    if (runningPercent === null && nbWaiting === 0) {
        return null;
    }

    return (
        <View style={STYLES.section}>
            <View style={STYLES.head}>
                <Text style={STYLES.title} accessibilityRole="header">
                    {LL.homeScreen.toTranscribe()}
                </Text>
                <Text style={STYLES.seeAll} onPress={onOpenQueue} accessibilityRole="button">
                    {LL.homeScreen.seeAll()}
                </Text>
            </View>
            <View style={STYLES.tiles}>
                <TranscriptionTile
                    runningPercent={runningPercent}
                    runningTitle={runningTitle}
                    runningDetail={runningDetail}
                    onOpenQueue={onOpenQueue}
                />
                <WaitingTile nbWaiting={nbWaiting} isCharging={isCharging} onOpenQueue={onOpenQueue} />
                {runningPercent === null || nbWaiting === 0 ? <View style={STYLES.spacer} /> : null}
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
    section: { gap: 10 },
    seeAll: {
        minHeight: Metric.TOUCH,
        paddingTop: 12,
        fontSize: 15,
        fontWeight: '600',
        color: PaperInk.TEXT,
        textDecorationLine: 'underline',
    },
    spacer: { flex: 1 },
    tiles: { flexDirection: 'row', gap: 12 },
    title: { fontSize: 20, fontWeight: '800', color: PaperInk.TEXT },
});
