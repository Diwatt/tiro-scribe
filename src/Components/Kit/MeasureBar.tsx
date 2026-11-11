import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    value: number;
    bandStart?: number;
    bandEnd?: number;
    median?: number;
    isOut?: boolean;
}

/** Horizontal scale: usual band with soft edges, median tick, and a dot for this encounter. Positions are 0–1. */
export function MeasureBar({ value, bandStart, bandEnd, median, isOut = false }: Props): React.JSX.Element {
    const hasBand = bandStart !== undefined && bandEnd !== undefined;
    const fade = hasBand ? Math.max(0.01, (bandEnd - bandStart) * 0.15) : 0;
    const span = (start: number, end: number): { left: `${number}%`; width: `${number}%` } => ({
        left: `${Math.max(0, start) * 100}%`,
        width: `${Math.max(0, Math.min(1, end) - Math.max(0, start)) * 100}%`,
    });

    return (
        <View style={STYLES.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={STYLES.track} />
            {hasBand ? (
                <>
                    <View style={[STYLES.band, STYLES.fade, span(bandStart - fade, bandEnd + fade)]} />
                    <View style={[STYLES.band, span(bandStart + fade, bandEnd - fade)]} />
                </>
            ) : null}
            {median !== undefined ? <View style={[STYLES.median, { left: `${median * 100}%` }]} /> : null}
            <View style={[STYLES.dot, isOut && STYLES.dotOut, { left: `${value * 100}%` }]} />
        </View>
    );
}


const STYLES = StyleSheet.create({
    band: { position: 'absolute', top: 2, height: 10, borderRadius: 5, backgroundColor: PaperInk.TRACK },
    bar: { height: 14, justifyContent: 'center' },
    dot: {
        position: 'absolute',
        top: 0,
        width: 14,
        height: 14,
        marginLeft: -7,
        borderRadius: 7,
        borderWidth: 2,
        borderColor: PaperInk.CARD,
        backgroundColor: PaperInk.INK,
    },
    dotOut: { backgroundColor: PaperInk.OCHRE },
    fade: { opacity: 0.5 },
    median: {
        position: 'absolute',
        top: 1,
        width: 2,
        height: 12,
        marginLeft: -1,
        borderRadius: 1,
        backgroundColor: PaperInk.CHEVRON,
    },
    track: { height: 2, borderRadius: 1, backgroundColor: PaperInk.CHIP },
});
