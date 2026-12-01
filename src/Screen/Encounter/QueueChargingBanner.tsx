import { Zap } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ProgressBar, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    remainingMinutes?: number;
    nbQueuedEncounters: number;
    overallProgress: number;
}

/** The transcription runs plugged in: the banner carries the overall progress. */
export function QueueChargingBanner(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.banner}>
            <View style={STYLES.row}>
                <View style={STYLES.icon}>
                    <Zap size={20} color={PaperInk.ACCENT_ON_DARK} strokeWidth={2.2} />
                </View>
                <View style={STYLES.flex}>
                    <Text style={STYLES.title}>{LL.queue.charging()}</Text>
                    {props.remainingMinutes !== undefined ? (
                        <Text style={STYLES.detail}>
                            {LL.queue.remaining({ minutes: props.remainingMinutes, count: props.nbQueuedEncounters })}
                        </Text>
                    ) : null}
                </View>
            </View>
            <ProgressBar
                progress={props.overallProgress}
                color={PaperInk.ACCENT_ON_DARK}
                track="rgba(255,255,255,0.14)"
                label={LL.queue.charging()}
            />
        </View>
    );
}

const STYLES = StyleSheet.create({
    banner: { gap: 14, padding: 18, borderRadius: 22, backgroundColor: PaperInk.ACCENT_NIGHT },
    detail: { fontSize: 13, color: PaperInk.ACCENT_ON_DARK },
    flex: { flex: 1, gap: 2 },
    icon: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { fontSize: 16, fontWeight: '600', color: PaperInk.WHITE },
});
