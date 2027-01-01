import type React from 'react';
import { StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import type { BeforeAfterView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BeforeAfterView';

interface Props {
    figure: BeforeAfterView;
    isLarge?: boolean;
    /** Before the habit exists: the first figure is the earlier encounters', never the usual value. */
    isToConfirm?: boolean;
}

/** The change in figures: usual value → today's value, unit last. */
export function VoiceBeforeAfter({ figure, isLarge = false, isToConfirm = false }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const figures = { usual: figure.usual, value: figure.value, unit: figure.unit };

    return (
        <Text
            style={[STYLES.figure, isLarge && STYLES.figureLarge]}
            accessibilityLabel={
                isToConfirm ? LL.voiceTab.earlierFigureLabel(figures) : LL.voiceTab.figureLabel(figures)
            }
        >
            {figure.usual}
            <Text style={[STYLES.arrow, isToConfirm && STYLES.arrowToConfirm]}>{' → '}</Text>
            <Text style={STYLES.value}>{figure.value}</Text>
            <Text style={[STYLES.unit, isLarge && STYLES.unitLarge]}>{` ${figure.unit}`}</Text>
        </Text>
    );
}

const STYLES = StyleSheet.create({
    arrow: { color: PaperInk.OCHRE, fontVariant: [Typeface.TABULAR_NUMS] },
    arrowToConfirm: { color: PaperInk.TEXT_MUTED },
    figure: { fontSize: 14, color: PaperInk.TEXT_MUTED, fontVariant: [Typeface.TABULAR_NUMS] },
    figureLarge: { fontSize: 22 },
    unit: { fontSize: 12 },
    unitLarge: { fontSize: 13 },
    value: { fontWeight: '600', color: PaperInk.TEXT, fontVariant: [Typeface.TABULAR_NUMS] },
});
