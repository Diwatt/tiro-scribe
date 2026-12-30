import { X } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { DevOverlayReading } from './DevOverlayReading';

export interface DevOverlayCardProps {
    reading: DevOverlayReading;
    onCollapse: () => void;
}

/**
 * DevOverlayCard - the expanded overlay panel: the phone grid (charger,
 * battery, thermal, power saver, memory, recording) above the processing
 * grid (phase, the running job and its elapsed time, what the pipeline waits
 * for, the pace, the last finished job, the ready-now count and the queue
 * counters). A one-second tick re-renders the elapsed times and the wait
 * countdowns between pipeline publishes. Every value carries a stable testID.
 */
export function DevOverlayCard({ reading, onCollapse }: DevOverlayCardProps): React.JSX.Element {
    const [nowMs, setNowMs] = React.useState(() => Date.now());
    React.useEffect(() => {
        const intervalId = setInterval(() => setNowMs(Date.now()), 1000);

        return () => clearInterval(intervalId);
    }, []);

    return (
        <View style={STYLES.card}>
            <View style={STYLES.header}>
                {/* SAFETY: in a dev-client build the Expo FAB covers the close
                 * button at the panel's corner: the title also collapses. */}
                <Pressable hitSlop={8} onPress={onCollapse} testID="overlay-collapse">
                    <Text style={STYLES.title}>Dev overlay</Text>
                </Pressable>
                <Pressable
                    hitSlop={12}
                    onPress={onCollapse}
                    testID="overlay-close"
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    style={STYLES.close}
                >
                    <X size={16} color={PaperInk.TEXT_MUTED} />
                </Pressable>
            </View>
            <ScrollView style={STYLES.content} maximumZoomScale={1} scrollEnabled>
                <Text style={STYLES.section}>
                    Phone
                </Text>
                <OverlayValue testID="overlay-charging" label="Charging" value={reading.device.isCharging ? 'yes' : 'no'} />
                <OverlayValue testID="overlay-battery" label="Battery" value={reading.getBatteryLabel()} />
                <OverlayValue
                    testID="overlay-thermal"
                    label="Thermal"
                    value={`${reading.getThermalLabel()}${reading.device.thermalHeadroom == null ? '' : ` (${reading.device.thermalHeadroom.toFixed(2)})`}`}
                />
                <OverlayValue
                    testID="overlay-power-saver"
                    label="Power saver"
                    value={reading.device.isPowerSaverActive ? 'yes' : 'no'}
                />
                <OverlayValue testID="overlay-memory" label="Memory" value={reading.getMemoryLabel() ?? 'unknown'} />
                <OverlayValue
                    testID="overlay-recording"
                    label="Recording"
                    value={reading.device.isRecordingInProgress ? 'yes' : 'no'}
                />

                <Text style={STYLES.section}>
                    Processing
                </Text>
                <OverlayValue testID="overlay-phase" label="Phase" value={reading.getPhaseLabel()} />
                <OverlayValue testID="overlay-current-job" label="Job" value={reading.getJobLabel(nowMs) ?? 'none'} />
                <OverlayValue testID="overlay-waiting" label="Waiting" value={reading.getWaitingLabel(nowMs) ?? '—'} />
                <OverlayValue testID="overlay-pace" label="Pace" value={reading.getPaceLabel() ?? '—'} />
                <OverlayValue testID="overlay-last-job" label="Last job" value={reading.getLastJobLabel() ?? '—'} />
                <OverlayValue
                    testID="overlay-ready-now"
                    label="Ready now"
                    value={String(reading.activity.nbProcessables)}
                />
                <OverlayValue testID="overlay-queue" label="Queue" value={reading.getQueueLabel() ?? 'unknown'} />
            </ScrollView>
        </View>
    );
}

interface OverlayValueProps {
    label: string;
    value: string;
    testID: string;
}

function OverlayValue({ label, value, testID }: OverlayValueProps): React.JSX.Element {
    return (
        <View style={STYLES.row}>
            <Text style={STYLES.label}>{label}</Text>
            <Text testID={testID} style={STYLES.value}>
                {value}
            </Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        backgroundColor: PaperInk.CARD,
        borderColor: PaperInk.LINE,
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        elevation: 4,
        maxHeight: 420,
        minWidth: 240,
        padding: 12,
        shadowColor: PaperInk.NIGHT,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.14,
        shadowRadius: 12,
    },
    close: {
        alignItems: 'center',
        backgroundColor: PaperInk.ACCENT_SOFT,
        borderRadius: 12,
        height: 24,
        justifyContent: 'center',
        width: 24,
    },
    content: {
        marginTop: 4,
    },
    header: {
        alignItems: 'center',
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    label: {
        color: PaperInk.TEXT_MUTED,
        flex: 1,
        fontSize: 11,
    },
    row: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 2,
    },
    section: {
        color: PaperInk.TEXT_SOFT,
        fontSize: 11,
        fontWeight: '600',
        letterSpacing: 0.6,
        marginBottom: 2,
        marginTop: 10,
        textTransform: 'uppercase',
    },
    title: {
        color: PaperInk.TEXT,
        fontSize: 14,
        fontWeight: '600',
    },
    value: {
        color: PaperInk.TEXT,
        flex: 2,
        fontSize: 11,
        fontVariant: ['tabular-nums'],
        textAlign: 'right',
    },
});
