import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ButtonKind, LargeTitle, Panel, PillButton, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    onEnterCode?: () => void;
    onRetryPassword?: () => void;
    onResetVault?: () => void;
}

/** Missing-kit screen: where to look for the kit, then the vault reset as the
 * last resort, leaving the destructive confirmation to the B3 recovery screen. */
export function KitMissingScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const places = [LL.kitRecovery.wherePrinted(), LL.kitRecovery.wherePdf(), LL.kitRecovery.whereManager()];

    return (
        <ScreenFrame
            footer={
                <>
                    <PillButton label={LL.kitRecovery.enterCode()} onPress={props.onEnterCode} />
                    <PillButton
                        label={LL.kitRecovery.retryPassword()}
                        kind={ButtonKind.Outline}
                        onPress={props.onRetryPassword}
                    />
                </>
            }
        >
            <LargeTitle title={LL.kitRecovery.missingTitle()} subtitle={LL.kitRecovery.missingBody()} isCompact />
            <Panel>
                <Text style={STYLES.whereTitle}>{LL.kitRecovery.whereTitle()}</Text>
                {places.map((place) => (
                    <View key={place} style={STYLES.place}>
                        <View style={STYLES.dot} />
                        <Text style={STYLES.placeText}>{place}</Text>
                    </View>
                ))}
            </Panel>
            <View style={STYLES.lastResort}>
                <Text style={TypeScale.CAPTION}>{LL.kitRecovery.resetWarning()}</Text>
                <Pressable onPress={props.onResetVault} accessibilityRole="button" style={STYLES.resetLink}>
                    <Text style={STYLES.resetText}>{LL.kitRecovery.resetVault()}</Text>
                </Pressable>
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    dot: { width: 5, height: 5, marginTop: 7, borderRadius: 3, backgroundColor: PaperInk.TEXT_MUTED },
    lastResort: { gap: 6, paddingHorizontal: 4 },
    place: { flexDirection: 'row', gap: 10 },
    placeText: { flex: 1, fontSize: 15, lineHeight: 21, color: PaperInk.TEXT },
    resetLink: { alignSelf: 'flex-start', paddingVertical: 6 },
    resetText: {
        fontSize: 15,
        fontWeight: '600',
        color: PaperInk.DANGER_INK,
        textDecorationLine: 'underline',
    },
    whereTitle: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT_MUTED },
});
