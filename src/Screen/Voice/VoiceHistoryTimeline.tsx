import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceHistoryTone } from '@/ViewModel/Voice/History/Value/VoiceHistoryTone';
import type { TimelineView } from '@/ViewModel/Voice/History/Value/TimelineView';
import { VoiceHistoryLegend } from './VoiceHistoryLegend';

interface Props {
    timeline: TimelineView;
}

/** One dot per encounter on a thin line, with the first and last dates and the legend. */
export function VoiceHistoryTimeline({ timeline }: Props): React.JSX.Element {
    return (
        <Panel>
            <View style={STYLES.track} accessible accessibilityLabel={timeline.accessibilityLabel}>
                <View style={STYLES.line} />
                {timeline.dots.map((dot) => (
                    <View
                        key={dot.encounterId}
                        style={[
                            STYLES.dot,
                            dot.tone === VoiceHistoryTone.Different && STYLES.different,
                            dot.tone === VoiceHistoryTone.Changed && STYLES.changed,
                            dot.tone === VoiceHistoryTone.Excluded && STYLES.excluded,
                        ]}
                    />
                ))}
            </View>
            <View style={STYLES.dates}>
                <Text style={STYLES.date}>{timeline.firstDateLabel}</Text>
                {timeline.dots.length > 1 ? <Text style={STYLES.date}>{timeline.lastDateLabel}</Text> : null}
            </View>
            <VoiceHistoryLegend usualLabel={timeline.usualLabel} tones={timeline.dots.map((dot) => dot.tone)} />
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    changed: { backgroundColor: PaperInk.OCHRE },
    date: { fontSize: 12, color: PaperInk.TEXT_SOFT },
    dates: { flexDirection: 'row', justifyContent: 'space-between' },
    different: { backgroundColor: PaperInk.INK },
    dot: { flexShrink: 1, width: 14, aspectRatio: 1, borderRadius: 7, backgroundColor: PaperInk.VOICE_EARLIER },
    excluded: {
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: PaperInk.CHEVRON_SOFT,
        backgroundColor: PaperInk.CARD,
    },
    line: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: PaperInk.LINE },
    track: { minHeight: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
