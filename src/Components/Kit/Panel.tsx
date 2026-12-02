import type React from 'react';
import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    children: ReactNode;
    isTonal?: boolean;
    isPadded?: boolean;
    style?: StyleProp<ViewStyle>;
}

/** Card surface: white with hairline border, or neutral tonal for highlighted content. */
export function Panel({ children, isTonal = false, isPadded = true, style }: Props): React.JSX.Element {
    return (
        <View style={[STYLES.panel, isTonal ? STYLES.tonal : STYLES.light, isPadded && STYLES.padded, style]}>
            {children}
        </View>
    );
}

const STYLES = StyleSheet.create({
    light: { backgroundColor: PaperInk.CARD, borderColor: PaperInk.LINE },
    padded: { padding: Metric.GUTTER, gap: 10 },
    panel: { borderRadius: Metric.RADIUS_CARD, borderWidth: 1, overflow: 'hidden' },
    tonal: { backgroundColor: PaperInk.ACCENT_SOFT, borderColor: PaperInk.ACCENT_SOFT },
});
