import { BatteryMedium, Clock, type LucideIcon, Plug, RotateCw, Thermometer, Zap } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { type QueueBannerView, QueueStatusKind } from '@/ViewModel/Queue/Value/QueueBannerView';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    status: QueueBannerView;
}

const ICONS: Record<QueueStatusKind, LucideIcon> = {
    [QueueStatusKind.ActiveOnBattery]: BatteryMedium,
    [QueueStatusKind.ActiveOnCharge]: Zap,
    [QueueStatusKind.CoolingDown]: Thermometer,
    [QueueStatusKind.Queued]: Clock,
    [QueueStatusKind.Retrying]: RotateCw,
    [QueueStatusKind.WaitingForCharge]: Plug,
};

/** Why the encounters wait. */
export function QueueStatusBanner({ status }: Props): React.JSX.Element {
    const Icon = ICONS[status.kind];

    return (
        <View style={STYLES.banner}>
            <View style={STYLES.icon}>
                <Icon size={20} color={PaperInk.PENDING_INK} strokeWidth={2.2} />
            </View>
            <View style={STYLES.flex}>
                <Text style={STYLES.title}>{status.title}</Text>
                {status.detail === null ? null : <Text style={STYLES.detail}>{status.detail}</Text>}
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 18,
        borderRadius: 22,
        backgroundColor: PaperInk.PENDING_SOFT,
    },
    detail: { fontSize: 13, lineHeight: 18, color: PaperInk.PENDING_INK },
    flex: { flex: 1, gap: 2 },
    icon: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: PaperInk.WHITE,
    },
    title: { fontSize: 16, fontWeight: '600', color: PaperInk.PENDING_INK },
});
