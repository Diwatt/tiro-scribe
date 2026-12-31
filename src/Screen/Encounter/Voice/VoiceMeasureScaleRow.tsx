import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { MeasureScaleView } from '@/ViewModel/Encounter/Sheet/Voice/Value/MeasureScaleView';

interface Props {
    scale: MeasureScaleView;
    isDivided?: boolean;
}

/** One measure on its fixed scale: grey dots for the earlier encounters, an ink dot for this one. */
export function VoiceMeasureScaleRow({ scale, isDivided = false }: Props): React.JSX.Element {
    return (
        <View style={[STYLES.row, isDivided && STYLES.divided]}>
            <Text style={STYLES.name}>{scale.name}</Text>
            <View style={STYLES.track} accessible accessibilityLabel={scale.accessibilityLabel}>
                <View style={STYLES.line} />
                {scale.previousPositions.map((position, index) => (
                    <View
                        // biome-ignore lint/suspicious/noArrayIndexKey: the dots are positional and never reordered
                        key={index}
                        style={[STYLES.previous, { left: `${position * 100}%` }]}
                    />
                ))}
                <View style={[STYLES.current, { left: `${scale.position * 100}%` }]} />
            </View>
            <View style={STYLES.ends}>
                <Text style={STYLES.end}>{scale.lowLabel}</Text>
                <Text style={STYLES.end}>{scale.highLabel}</Text>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    current: {
        position: 'absolute',
        top: 2,
        width: 16,
        height: 16,
        marginLeft: -8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: PaperInk.CARD,
        backgroundColor: PaperInk.INK,
    },
    divided: { borderTopWidth: 1, borderTopColor: PaperInk.LINE },
    end: { fontSize: 12, color: PaperInk.TEXT_MUTED },
    ends: { flexDirection: 'row', justifyContent: 'space-between' },
    line: { position: 'absolute', top: 9, left: -8, right: -8, height: 2, borderRadius: 1, backgroundColor: PaperInk.LINE },
    name: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    previous: {
        position: 'absolute',
        top: 4,
        width: 12,
        height: 12,
        marginLeft: -6,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: PaperInk.CARD,
        backgroundColor: PaperInk.VOICE_EARLIER,
    },
    row: { gap: 6, paddingVertical: 12, paddingHorizontal: 18 },
    track: { height: 20, marginHorizontal: 8 },
});
