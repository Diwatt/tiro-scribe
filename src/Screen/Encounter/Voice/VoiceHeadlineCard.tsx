import { Check } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ComparedVoiceView';

interface Props {
    view: ComparedVoiceView;
}

/** The one sentence the therapist reads first: the strongest change, or that the voice is as usual. */
export function VoiceHeadlineCard({ view }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const headline = view.headline;

    if (headline.isStable) {
        return (
            <View style={[STYLES.card, STYLES.stable]}>
                <View style={STYLES.check}>
                    <Check size={18} color={PaperInk.PROGRESS_INK} strokeWidth={2.6} />
                </View>
                <View style={STYLES.stableTexts}>
                    <Text style={STYLES.stableTitle} accessibilityRole="header">
                        {headline.title}
                    </Text>
                    {headline.detail === null ? null : <Text style={STYLES.context}>{headline.detail}</Text>}
                </View>
            </View>
        );
    }

    return (
        <View style={STYLES.card}>
            <Text style={STYLES.context}>{LL.voiceTab.headlineContext()}</Text>
            <Text style={STYLES.headline} accessibilityRole="header">
                {headline.title}
            </Text>
            {headline.detail === null ? null : <Text style={STYLES.more}>{headline.detail}</Text>}
            {view.usualAspects.length > 0 ? <Text style={STYLES.rest}>{LL.voiceTab.restUsual()}</Text> : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        gap: 14,
        paddingTop: 18,
        paddingHorizontal: 18,
        paddingBottom: 16,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    check: {
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: PaperInk.PROGRESS_SOFT,
    },
    context: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED },
    headline: { fontSize: 21, lineHeight: 28, fontWeight: '600', color: PaperInk.TEXT },
    more: { fontSize: 16, lineHeight: 22, fontWeight: '500', color: PaperInk.TEXT },
    rest: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
    stable: { flexDirection: 'row', alignItems: 'flex-start' },
    stableTexts: { flex: 1, gap: 6 },
    stableTitle: { fontSize: 19, lineHeight: 26, fontWeight: '600', color: PaperInk.TEXT },
});
