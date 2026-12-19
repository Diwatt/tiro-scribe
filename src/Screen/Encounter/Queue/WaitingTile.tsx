import { Plug } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    nbWaiting: number;
    isCharging: boolean;
    onOpenQueue?: () => void;
}

/** The encounters waiting in the queue: plugged in they are queued, else they wait for the next charge. */
export function WaitingTile({ nbWaiting, isCharging, onOpenQueue }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();

    if (nbWaiting === 0) {
        return null;
    }

    return (
        <Pressable onPress={onOpenQueue} accessibilityRole="button" style={[STYLES.tile, STYLES.tileWaiting]}>
            <View style={STYLES.icon}>
                <Plug size={22} color={PaperInk.PENDING_INK} strokeWidth={2} />
            </View>
            <View style={STYLES.texts}>
                <Text style={[STYLES.title, STYLES.waitingInk]}>{LL.homeScreen.waiting({ count: nbWaiting })}</Text>
                <Text style={[STYLES.detail, STYLES.waitingInk]}>
                    {isCharging ? LL.homeScreen.queued() : LL.homeScreen.nextCharge()}
                </Text>
            </View>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 13, opacity: 0.85 },
    icon: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.7)',
    },
    texts: { gap: 2 },
    tile: { flex: 1, gap: 12, padding: 16, borderRadius: 26 },
    tileWaiting: { backgroundColor: PaperInk.PENDING_SOFT },
    title: { fontSize: 15, fontWeight: '700' },
    waitingInk: { color: PaperInk.PENDING_INK },
});
