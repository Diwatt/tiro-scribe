import { IconButton, Surface, Text, useTheme } from 'react-native-paper';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { DevOverlaySnapshot } from './DevOverlaySnapshot';

export interface DevOverlayCardProps {
    snapshot: DevOverlaySnapshot;
    onCollapse: () => void;
}

/**
 * DevOverlayCard - the expanded overlay panel: the phone grid (charger,
 * battery, thermal, power saver, memory, recording) above the processing
 * grid (phase, running unit, wait reason and its cause, cooldown remaining,
 * pace, queue counters). Every value carries a stable testID.
 */
export function DevOverlayCard({ snapshot, onCollapse }: DevOverlayCardProps): React.JSX.Element {
    const theme = useTheme();
    const cooldownMs = snapshot.getCooldownRemainingMs(Date.now());

    return (
        <Surface style={STYLES.card} elevation={4}>
            <View style={STYLES.header}>
                {/* SAFETY: in a dev-client build the Expo FAB covers the close
                 * button at the panel's corner: the title also collapses. */}
                <Pressable hitSlop={8} onPress={onCollapse} testID="overlay-collapse">
                    <Text variant="titleSmall">Dev overlay</Text>
                </Pressable>
                <IconButton icon="close" size={16} onPress={onCollapse} testID="overlay-close" />
            </View>
            <ScrollView style={STYLES.content} maximumZoomScale={1} scrollEnabled>
                <Text variant="labelMedium" style={STYLES.section}>
                    Phone
                </Text>
                <OverlayValue testID="overlay-charging" label="Charging" value={snapshot.device.isCharging ? 'yes' : 'no'} />
                <OverlayValue testID="overlay-battery" label="Battery" value={snapshot.getBatteryLabel()} />
                <OverlayValue
                    testID="overlay-thermal"
                    label="Thermal"
                    value={`${snapshot.getThermalLabel()}${snapshot.device.thermalHeadroom == null ? '' : ` (${snapshot.device.thermalHeadroom.toFixed(2)})`}`}
                />
                <OverlayValue
                    testID="overlay-power-saver"
                    label="Power saver"
                    value={snapshot.device.isPowerSaverActive ? 'yes' : 'no'}
                />
                <OverlayValue testID="overlay-memory" label="Memory" value={snapshot.getMemoryLabel() ?? 'unknown'} />
                <OverlayValue
                    testID="overlay-recording"
                    label="Recording"
                    value={snapshot.device.isRecordingInProgress ? 'yes' : 'no'}
                />

                <Text variant="labelMedium" style={STYLES.section}>
                    Processing
                </Text>
                <OverlayValue testID="overlay-phase" label="Phase" value={snapshot.getPhaseLabel()} />
                <OverlayValue testID="overlay-current-unit" label="Unit" value={snapshot.getUnitLabel() ?? 'none'} />
                <OverlayValue testID="overlay-wait-reason" label="Wait" value={snapshot.getWaitLabel() ?? 'none'} />
                <OverlayValue
                    testID="overlay-waiting-for"
                    label="Waiting for"
                    value={snapshot.activity.wait?.waitingFor ?? 'none'}
                />
                <OverlayValue
                    testID="overlay-cooldown"
                    label="Cooldown"
                    value={cooldownMs == null ? 'none' : `${Math.ceil(cooldownMs / 1000)}s`}
                />
                <OverlayValue testID="overlay-pace" label="Pace" value={snapshot.getPaceLabel() ?? 'none'} />
                <OverlayValue
                    testID="overlay-nb-processables"
                    label="Processable"
                    value={String(snapshot.activity.nbProcessables)}
                />
                <OverlayValue testID="overlay-queue" label="Queue" value={snapshot.getQueueLabel() ?? 'unknown'} />
            </ScrollView>
        </Surface>
    );
}

interface OverlayValueProps {
    label: string;
    value: string;
    testID: string;
}

function OverlayValue({ label, value, testID }: OverlayValueProps): React.JSX.Element {
    const theme = useTheme();

    return (
        <View style={STYLES.row}>
            <Text variant="labelSmall" style={[STYLES.label, { color: theme.colors.onSurfaceVariant }]}>
                {label}
            </Text>
            <Text testID={testID} variant="labelSmall" style={STYLES.value}>
                {value}
            </Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        borderRadius: 12,
        maxHeight: 420,
        minWidth: 240,
        padding: 8,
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
        flex: 1,
    },
    row: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 2,
    },
    section: {
        marginTop: 8,
    },
    value: {
        flex: 2,
        textAlign: 'right',
    },
});
