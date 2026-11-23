import { Text, Surface } from 'react-native-paper';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { DevOverlaySnapshot } from './DevOverlaySnapshot';

export interface DevOverlayPillProps {
    snapshot: DevOverlaySnapshot;
    onExpand: () => void;
}

/**
 * DevOverlayPill - the collapsed overlay: one compact row with the battery
 * and charger state, the thermal level and the processing headline - the
 * running unit, or the pace, or the reason the processing waits on. A tap expands
 * the full panel.
 */
export function DevOverlayPill({ snapshot, onExpand }: DevOverlayPillProps): React.JSX.Element {
    const headline = snapshot.getUnitLabel() ?? snapshot.getWaitLabel() ?? snapshot.getPaceLabel() ?? snapshot.getPhaseLabel();

    return (
        <Pressable testID="overlay-pill" onPress={onExpand}>
            <Surface style={STYLES.pill} elevation={3}>
                <Text testID="overlay-pill-battery" variant="labelSmall" style={STYLES.text}>
                    {snapshot.getBatteryLabel()}
                </Text>
                <Text testID="overlay-pill-thermal" variant="labelSmall" style={STYLES.text}>
                    {snapshot.getThermalLabel()}
                </Text>
                <Text testID="overlay-pill-unit" variant="labelSmall" style={STYLES.text}>
                    {headline}
                </Text>
            </Surface>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    pill: {
        alignItems: 'center',
        borderRadius: 16,
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: 10,
        paddingVertical: 6,
    },
    text: {
        fontVariant: ['tabular-nums'],
    },
});
