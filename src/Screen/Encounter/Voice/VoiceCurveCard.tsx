import type { ReactNode } from 'react';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';

interface Props {
    title: string;
    meta: string;
    durationMinutes: number;
    midMinutes: number;
    footnote?: string;
    children: ReactNode;
}

/** One curve of the encounter: title and median, the chart, then a minutes axis. */
export function VoiceCurveCard({ title, meta, durationMinutes, midMinutes, footnote, children }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel>
            <View style={STYLES.head}>
                <Text style={STYLES.title}>{title}</Text>
                <Text style={STYLES.meta}>{meta}</Text>
            </View>
            {children}
            <View style={STYLES.axis}>
                <Text style={STYLES.axisText}>{LL.voiceTab.axisStart()}</Text>
                <Text style={STYLES.axisText}>{LL.voiceTab.axisMinutes({ minutes: midMinutes })}</Text>
                <Text style={STYLES.axisText}>{LL.voiceTab.axisMinutes({ minutes: durationMinutes })}</Text>
            </View>
            {footnote ? <Text style={STYLES.footnote}>{footnote}</Text> : null}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    axis: { flexDirection: 'row', justifyContent: 'space-between' },
    axisText: { fontSize: 11, color: PaperInk.TEXT_SOFT },
    footnote: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
    meta: { fontSize: 13, color: PaperInk.TEXT_MUTED, fontVariant: [Typeface.TABULAR_NUMS] },
    title: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
