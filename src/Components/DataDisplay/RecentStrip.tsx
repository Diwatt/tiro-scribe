import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { RecentMark } from '@/Pipeline';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    marks: readonly RecentMark[];
    label: string;
}

/** Row of small cells for the last encounters: ochre when out of range, dashed when the encounter does not exist yet. */
export function RecentStrip({ marks, label }: Props): React.JSX.Element {
    return (
        <View style={STYLES.strip} accessible accessibilityLabel={label}>
            {marks.map((mark, index) => (
                <View
                    // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional and never reordered
                    key={index}
                    style={[
                        STYLES.cell,
                        mark === RecentMark.OutOfRange && STYLES.out,
                        mark === RecentMark.Missing && STYLES.missing,
                    ]}
                />
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    cell: { width: 12, height: 6, borderRadius: 2, backgroundColor: PaperInk.LINE_STRONG },
    missing: {
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: PaperInk.LINE_STRONG,
    },
    out: { backgroundColor: PaperInk.OCHRE },
    strip: { flexDirection: 'row', gap: 3, paddingTop: 2 },
});
