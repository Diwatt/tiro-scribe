import { observer } from '@legendapp/state/react';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Switch, Text } from 'react-native-paper';
import { Container } from '@/Core/Container';
import { DevOverlayState } from './DevOverlayState';

/** The dev-console switch of the overlay: label + toggle, persisted by the
 * overlay's own state. */
export const DevOverlaySwitch = observer(function DevOverlaySwitch(): React.JSX.Element {
    const devOverlay = Container.get(DevOverlayState);

    return (
        <View style={STYLES.row}>
            <Text variant="labelSmall" style={STYLES.label}>
                Overlay
            </Text>
            <Switch
                value={devOverlay.isEnabled$.get()}
                onValueChange={(value) => devOverlay.setEnabled(value)}
                testID="overlay-toggle"
            />
        </View>
    );
});

const STYLES = StyleSheet.create({
    label: {
        marginHorizontal: 4,
    },
    row: {
        alignItems: 'center',
        flexDirection: 'row',
    },
});
