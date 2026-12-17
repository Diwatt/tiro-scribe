import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { ComparedVoiceReading } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceWording } from './VoiceWording';

interface Props {
    reading: ComparedVoiceReading;
}

/** The one sentence the therapist reads first: the strongest change, or that the voice is as usual. */
export function VoiceHeadlineCard({ reading }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const [strongest, ...others] = reading.changes;
    const headline = strongest
        ? VoiceWording.getTitle(LL, strongest.kind, strongest.direction)
        : LL.voiceTab.stableTitle();
    const more =
        others.length === 0
            ? null
            : others.length === 1
              ? LL.voiceTab.headlineMoreOne()
              : LL.voiceTab.headlineMoreMany({ count: others.length });

    return (
        <View style={STYLES.card}>
            <Text style={STYLES.context}>{LL.voiceTab.headlineContext()}</Text>
            <Text style={STYLES.headline} accessibilityRole="header">
                {headline}
            </Text>
            {more !== null ? <Text style={STYLES.more}>{more}</Text> : null}
            {strongest && reading.usualAspects.length > 0 ? (
                <Text style={STYLES.rest}>{LL.voiceTab.restUsual()}</Text>
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        gap: 8,
        paddingTop: 18,
        paddingHorizontal: 18,
        paddingBottom: 16,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    context: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    headline: { fontSize: 21, lineHeight: 28, fontWeight: '600', color: PaperInk.TEXT },
    more: { fontSize: 16, lineHeight: 22, fontWeight: '500', color: PaperInk.TEXT },
    rest: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
});
