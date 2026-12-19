import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { ProgressRing } from './ProgressRing';

interface Props {
    runningPercent: number | null;
    runningDetail: string | null;
    onOpenQueue: () => void;
}

/** The running transcription, with its circular progress. */
export function TranscriptionTile({ runningPercent, runningDetail, onOpenQueue }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();

    if (runningPercent === null) {
        return null;
    }

    return (
        <Pressable onPress={onOpenQueue} accessibilityRole="button" style={[STYLES.tile, STYLES.tileRunning]}>
            <ProgressRing percent={runningPercent} />
            <View style={STYLES.texts}>
                <Text style={[STYLES.title, STYLES.runningInk]}>
                    {LL.homeScreen.running({ percent: runningPercent })}
                </Text>
                {runningDetail ? <Text style={[STYLES.detail, STYLES.runningInk]}>{runningDetail}</Text> : null}
            </View>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 13, opacity: 0.85 },
    runningInk: { color: PaperInk.PROGRESS_INK },
    texts: { gap: 2 },
    tile: { flex: 1, gap: 12, padding: 16, borderRadius: 26 },
    tileRunning: { backgroundColor: PaperInk.PROGRESS_SOFT },
    title: { fontSize: 15, fontWeight: '700' },
});
