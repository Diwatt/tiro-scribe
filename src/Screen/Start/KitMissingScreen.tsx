import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
    ButtonKind,
    GroupedList,
    LargeTitle,
    NavigationBar,
    PillButton,
    ScreenFrame,
    SectionLabel,
    Text,
} from '@/Components';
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
        <ScreenFrame>
            <NavigationBar backLabel={LL.kitRecovery.backToCode()} onBack={props.onEnterCode} />
            <LargeTitle title={LL.kitRecovery.missingTitle()} subtitle={LL.kitRecovery.missingBody()} isCompact />
            <SectionLabel label={LL.kitRecovery.whereTitle()} />
            <GroupedList>
                {places.map((place) => (
                    <Text key={place} style={STYLES.place}>
                        {place}
                    </Text>
                ))}
            </GroupedList>
            <PillButton label={LL.kitRecovery.enterCode()} onPress={props.onEnterCode} />
            <PillButton
                label={LL.kitRecovery.retryPassword()}
                kind={ButtonKind.Outline}
                height={50}
                onPress={props.onRetryPassword}
            />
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
    lastResort: { gap: 2, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: PaperInk.LINE },
    place: { paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, lineHeight: 22, color: PaperInk.TEXT },
    resetLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    resetText: { fontSize: 16, fontWeight: '500', color: PaperInk.ACCENT },
});
