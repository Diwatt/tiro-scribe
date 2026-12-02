import { observer } from '@legendapp/state/react';
import type React from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import { PaperInk } from '@/theme/PaperInk';
import { DevOverlayState } from './DevOverlayState';

/** The dev-console switch of the overlay: label + toggle, persisted by the
 * overlay's own state. */
export const DevOverlaySwitch = observer(function DevOverlaySwitch(): React.JSX.Element {
    const devOverlay = Container.get(DevOverlayState);

    return (
        <View style={STYLES.row}>
            <Text style={STYLES.label}>
                Overlay
            </Text>
            <Switch
                value={devOverlay.isEnabled$.get()}
                onValueChange={(value) => devOverlay.setEnabled(value)}
                testID="overlay-toggle"
                accessibilityLabel="Overlay"
                trackColor={{ false: PaperInk.TRACK, true: PaperInk.PROGRESS }}
                thumbColor={PaperInk.WHITE}
                ios_backgroundColor={PaperInk.TRACK}
            />
        </View>
    );
});

const STYLES = StyleSheet.create({
    label: {
        color: PaperInk.TEXT_MUTED,
        fontSize: 13,
        fontWeight: '600',
        marginHorizontal: 4,
    },
    row: {
        alignItems: 'center',
        flexDirection: 'row',
    },
});
