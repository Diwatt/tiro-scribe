import { observer } from '@legendapp/state/react';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Container } from '@/Core/Container';
import { DevOverlayCard } from './DevOverlayCard';
import { DevOverlayPill } from './DevOverlayPill';
import { DevOverlayState } from './DevOverlayState';

/**
 * DevOverlay - the always-on dev overlay: a pill above every screen while
 * enabled, a tap on it expands the full phone/processing panel. The enabled
 * choice persists; the overlay renders nothing until the switch is on.
 */
export const DevOverlay = observer((): React.JSX.Element | null => {
    const overlayState = Container.get(DevOverlayState);
    const isEnabled = overlayState.isEnabled$.get();
    const snapshot = overlayState.snapshot$.get();
    const [isExpanded, setIsExpanded] = React.useState<boolean>(false);

    if (!isEnabled) {
        return null;
    }

    return (
        <View pointerEvents="box-none" style={STYLES.anchor}>
            {isExpanded ? (
                <DevOverlayCard snapshot={snapshot} onCollapse={() => setIsExpanded(false)} />
            ) : (
                <DevOverlayPill snapshot={snapshot} onExpand={() => setIsExpanded(true)} />
            )}
        </View>
    );
});

const STYLES = StyleSheet.create({
    anchor: {
        alignSelf: 'flex-end',
        position: 'absolute',
        right: 12,
        top: 56,
        zIndex: 1000,
    },
});
