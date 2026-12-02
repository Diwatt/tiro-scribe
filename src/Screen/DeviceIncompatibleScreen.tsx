import { Smartphone } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, ScreenFrame, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';

/** Shown when the hardware gate rejects the phone. */
export function DeviceIncompatibleScreen(): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <View style={STYLES.body}>
                <View style={STYLES.tile}>
                    <Smartphone size={30} color={PaperInk.OCHRE_INK} strokeWidth={2} />
                </View>
                <View style={STYLES.heading}>
                    <Text style={STYLES.title} accessibilityRole="header">
                        {LL.device.notSupported()}
                    </Text>
                    <Text style={STYLES.subtitle}>{LL.device.notSupportedMessage()}</Text>
                </View>
                <Panel>
                    <Text style={STYLES.hint}>{LL.device.notSupportedHint()}</Text>
                </Panel>
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    body: { gap: 22, paddingTop: 40, paddingHorizontal: 8 },
    heading: { gap: 10 },
    hint: { fontSize: 15, lineHeight: 22, color: PaperInk.TEXT },
    subtitle: { fontSize: 16, lineHeight: 23, color: PaperInk.TEXT_MUTED },
    tile: {
        width: 64,
        height: 64,
        borderRadius: 20,
        backgroundColor: PaperInk.OCHRE_SOFT,
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: { fontSize: 30, lineHeight: 33, fontWeight: '700', letterSpacing: -0.6, color: PaperInk.TEXT },
});
