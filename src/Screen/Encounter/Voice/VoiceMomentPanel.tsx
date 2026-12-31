import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Panel, Tag, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { MomentTimelineView } from '@/ViewModel/Encounter/Sheet/Voice/Value/MomentTimelineView';

interface Props {
    moments: MomentTimelineView;
    onOpenTranscript?: () => void;
}

/** When the counted events fall in the encounter. TODO(data): the sample tag goes with the real moments. */
export function VoiceMomentPanel({ moments, onOpenTranscript }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel style={STYLES.panel}>
            <View style={STYLES.head}>
                <Text style={STYLES.title}>{LL.voiceTab.momentsTitle()}</Text>
                <Tag label={LL.sampleContent.tag()} tone={Tone.Pending} />
            </View>
            <View style={STYLES.timeline} accessible accessibilityLabel={LL.voiceTab.momentsLabel()}>
                <View style={STYLES.track} />
                {moments.positions.map((position) => (
                    <View key={position} style={[STYLES.mark, { left: `${position * 100}%` }]} />
                ))}
            </View>
            <View style={STYLES.head}>
                <Text style={STYLES.end}>{LL.voiceTab.momentsStart()}</Text>
                <Text style={STYLES.end}>{LL.voiceTab.momentsEnd()}</Text>
            </View>
            <Text style={STYLES.sentence}>{moments.sentence}</Text>
            {onOpenTranscript === undefined ? null : (
                <Pressable onPress={onOpenTranscript} accessibilityRole="button" hitSlop={6} style={STYLES.action}>
                    <Text style={STYLES.actionLabel}>{LL.voiceTab.momentsAction()}</Text>
                    <ChevronRight size={14} color={PaperInk.INK} strokeWidth={2.6} />
                </Pressable>
            )}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    action: { alignSelf: 'flex-start', minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4 },
    actionLabel: { fontSize: 14, fontWeight: '600', color: PaperInk.INK },
    end: { fontSize: 11, color: PaperInk.TEXT_SOFT },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    mark: {
        position: 'absolute',
        top: 6,
        width: 2.4,
        height: 32,
        marginLeft: -1.2,
        borderRadius: 2,
        backgroundColor: PaperInk.OCHRE,
    },
    panel: { gap: 8, padding: 14 },
    sentence: { fontSize: 13, lineHeight: 19, color: PaperInk.INK_PRESSED },
    timeline: { height: 44 },
    title: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    track: { marginTop: 17, height: 10, borderRadius: 5, backgroundColor: PaperInk.CHIP },
});
