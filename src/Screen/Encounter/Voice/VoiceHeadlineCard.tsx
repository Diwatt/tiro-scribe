import { Check } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Value/ComparedVoiceView';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceWording } from '@/ViewModel/Encounter/Sheet/VoiceWording';

interface Props {
    reading: ComparedVoiceView;
}

/** The one sentence the therapist reads first: the strongest change, or that the voice is as usual. */
export function VoiceHeadlineCard({ reading }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const headline = VoiceWording.getHeadline(LL, reading.changes);

    return (
        <View style={STYLES.card}>
            <Text style={STYLES.context}>{LL.voiceTab.headlineContext()}</Text>
            <Text style={STYLES.headline} accessibilityRole="header">
                {headline.title}
            </Text>
            {headline.isStable && headline.detail !== null ? (
                <View style={STYLES.stable}>
                    <Check size={18} color={PaperInk.PROGRESS} strokeWidth={2.6} />
                    <Text style={STYLES.stableText}>{headline.detail}</Text>
                </View>
            ) : headline.detail !== null ? (
                <Text style={STYLES.more}>{headline.detail}</Text>
            ) : null}
            {reading.changes.length > 0 && reading.usualAspects.length > 0 ? (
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
    stable: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    stableText: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '500', color: PaperInk.TEXT },
});
