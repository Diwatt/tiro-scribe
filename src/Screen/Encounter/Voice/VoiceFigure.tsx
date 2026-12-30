import type React from 'react';
import { StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import type { VoiceFigureView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceFigureView';

interface Props {
    figure: VoiceFigureView;
    isLarge?: boolean;
}

/** The change in figures: usual value → today's value, unit last. */
export function VoiceFigure({ figure, isLarge = false }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Text
            style={[STYLES.figure, isLarge && STYLES.figureLarge]}
            accessibilityLabel={LL.voiceTab.figureLabel({
                usual: figure.usual,
                value: figure.value,
                unit: figure.unit,
            })}
        >
            {figure.usual}
            <Text style={STYLES.arrow}>{' → '}</Text>
            <Text style={STYLES.value}>{figure.value}</Text>
            <Text style={[STYLES.unit, isLarge && STYLES.unitLarge]}>{` ${figure.unit}`}</Text>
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
