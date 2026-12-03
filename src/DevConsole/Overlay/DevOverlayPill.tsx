import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/Components/Kit';
import { PaperInk } from '@/theme/PaperInk';
import type { DevOverlaySnapshot } from './DevOverlaySnapshot';

export interface DevOverlayPillProps {
    snapshot: DevOverlaySnapshot;
    onExpand: () => void;
}

/**
 * DevOverlayPill - the collapsed overlay: one compact row with the battery
 * and charger state, the thermal level and the processing headline - the
 * running job, or the pace, or the reason the processing waits on. A tap expands
 * the full panel.
 */
export function DevOverlayPill({ snapshot, onExpand }: DevOverlayPillProps): React.JSX.Element {
    const nowMs = Date.now();
    const headline =
        snapshot.getJobLabel(nowMs) ?? snapshot.getWaitingLabel(nowMs) ?? snapshot.getPaceLabel() ?? snapshot.getPhaseLabel();

    return (
        <Pressable testID="overlay-pill" onPress={onExpand} style={STYLES.pill}>
            <Text testID="overlay-pill-battery" style={STYLES.text}>
                {snapshot.getBatteryLabel()}
            </Text>
            <Text testID="overlay-pill-thermal" style={STYLES.text}>
                {snapshot.getThermalLabel()}
            </Text>
            <Text testID="overlay-pill-job" style={STYLES.text}>
                {headline}
            </Text>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    pill: {
        alignItems: 'center',
        backgroundColor: PaperInk.CARD,
        borderColor: PaperInk.LINE,
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        elevation: 3,
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: 10,
        paddingVertical: 6,
        shadowColor: PaperInk.NIGHT,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.12,
        shadowRadius: 6,
    },
    text: {
        color: PaperInk.TEXT,
        fontSize: 11,
        fontVariant: ['tabular-nums'],
    },
});
