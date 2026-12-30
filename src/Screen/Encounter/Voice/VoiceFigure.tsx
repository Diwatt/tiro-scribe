import type React from 'react';
import { StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { VoiceChange } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceChange';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import { VoiceWording } from '@/ViewModel/Encounter/Sheet/Voice/VoiceWording';

interface Props {
    change: VoiceChange;
    isLarge?: boolean;
}

/** The change in figures: usual value → today's value, unit last. */
export function VoiceFigure({ change, isLarge = false }: Props): React.JSX.Element {
    const { LL, locale } = useLocalization();
    const usual = VoiceWording.formatValue(change.kind, change.usualValue, locale);
    const value = VoiceWording.formatValue(change.kind, change.value, locale);
    const unit = VoiceWording.getUnit(LL, change.kind);

    return (
        <Text
            style={[STYLES.figure, isLarge && STYLES.figureLarge]}
            accessibilityLabel={LL.voiceTab.figureLabel({ usual, value, unit })}
        >
            {usual}
            <Text style={STYLES.arrow}>{' → '}</Text>
            <Text style={STYLES.value}>{value}</Text>
            <Text style={[STYLES.unit, isLarge && STYLES.unitLarge]}>{` ${unit}`}</Text>
        </Text>
    );
}

const STYLES = StyleSheet.create({
    arrow: { color: PaperInk.OCHRE, fontVariant: [Typeface.TABULAR_NUMS] },
    figure: { fontSize: 14, color: PaperInk.TEXT_MUTED, fontVariant: [Typeface.TABULAR_NUMS] },
    figureLarge: { fontSize: 22 },
    unit: { fontSize: 12 },
    unitLarge: { fontSize: 13 },
    value: { fontWeight: '600', color: PaperInk.TEXT, fontVariant: [Typeface.TABULAR_NUMS] },
});
