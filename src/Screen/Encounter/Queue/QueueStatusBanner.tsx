import { BatteryMedium, Clock, type LucideIcon, Plug, RotateCw, Thermometer, Zap } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ProgressBar, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { type QueueBannerView, QueueStatusKind } from '@/ViewModel/Queue/Value/QueueBannerView';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    status: QueueBannerView;
    remainingMinutes?: number;
    nbQueuedEncounters: number;
    overallProgress: number;
}

const ICONS: Record<QueueStatusKind, LucideIcon> = {
    [QueueStatusKind.ActiveOnBattery]: BatteryMedium,
    [QueueStatusKind.ActiveOnCharge]: Zap,
    [QueueStatusKind.CoolingDown]: Thermometer,
    [QueueStatusKind.Queued]: Clock,
    [QueueStatusKind.Retrying]: RotateCw,
    [QueueStatusKind.WaitingForCharge]: Plug,
};

/** Why the queue runs or holds: dark with the overall progress while it runs, pale while it waits. */
export function QueueStatusBanner({
    status,
    remainingMinutes,
    nbQueuedEncounters,
    overallProgress,
}: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isActive = status.isActive();
    const Icon = ICONS[status.kind];
    const detail =
        isActive && remainingMinutes !== undefined
            ? LL.queue.remaining({ minutes: remainingMinutes, count: nbQueuedEncounters })
            : status.detail;

    return (
        <View style={[STYLES.banner, isActive ? STYLES.bannerActive : STYLES.bannerWaiting]}>
            <View style={STYLES.row}>
                <View style={[STYLES.icon, isActive ? STYLES.iconActive : STYLES.iconWaiting]}>
                    <Icon
                        size={20}
                        color={isActive ? PaperInk.ACCENT_ON_DARK : PaperInk.PENDING_INK}
                        strokeWidth={2.2}
                    />
                </View>
                <View style={STYLES.flex}>
                    <Text style={[STYLES.title, isActive ? STYLES.titleActive : STYLES.waitingInk]}>{status.title}</Text>
                    {detail !== null ? (
                        <Text style={[STYLES.detail, isActive ? STYLES.detailActive : STYLES.waitingInk]}>{detail}</Text>
                    ) : null}
                </View>
            </View>
            {isActive ? (
                <ProgressBar
                    progress={overallProgress}
                    color={PaperInk.ACCENT_ON_DARK}
                    track="rgba(255,255,255,0.14)"
                    label={status.title}
                />
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    banner: { gap: 14, padding: 18, borderRadius: 22 },
    bannerActive: { backgroundColor: PaperInk.ACCENT_NIGHT },
    bannerWaiting: { backgroundColor: PaperInk.PENDING_SOFT },
    detail: { fontSize: 13, lineHeight: 18 },
    detailActive: { color: PaperInk.ACCENT_ON_DARK },
    flex: { flex: 1, gap: 2 },
    icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    iconActive: { backgroundColor: 'rgba(255,255,255,0.12)' },
    iconWaiting: { backgroundColor: PaperInk.WHITE },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { fontSize: 16, fontWeight: '600' },
    titleActive: { color: PaperInk.WHITE },
    waitingInk: { color: PaperInk.PENDING_INK },
});
