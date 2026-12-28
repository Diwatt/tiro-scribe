import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { RecoveryCode } from '@/Security';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    code: string;
}

/** The three visual groups of the recovery code, derived from the typed field. */
export function KitCodeBoxes({ code }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const groups = RecoveryCode.canonicalize(code).split('-');
    const nbGroups = RecoveryCode.CODE_LENGTH / RecoveryCode.GROUP_LENGTH;

    return (
        <View style={STYLES.boxes} accessible accessibilityLabel={LL.kitStep.codeLabel()}>
            {Array.from({ length: nbGroups }, (_, index) => (
                <View key={`group-${String(index)}`} style={STYLES.box}>
                    <Text style={STYLES.boxText}>{groups[index] ?? ''}</Text>
                </View>
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    box: {
        flex: 1,
        minHeight: 58,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Metric.RADIUS_SMALL,
        borderWidth: 1,
        borderColor: PaperInk.LINE_STRONG,
        backgroundColor: PaperInk.CARD,
    },
    boxText: {
        fontSize: 20,
        fontWeight: '600',
        letterSpacing: 2,
        color: PaperInk.TEXT,
        fontVariant: ['tabular-nums'],
    },
    boxes: { flexDirection: 'row', gap: 8 },
});
