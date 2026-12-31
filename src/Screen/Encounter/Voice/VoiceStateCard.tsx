import type React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { NotComparableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/NotComparableVoiceView';
import type { ProcessingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ProcessingVoiceView';
import type { UnavailableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/UnavailableVoiceView';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';

interface Props {
    view: NotComparableVoiceView | ProcessingVoiceView | UnavailableVoiceView;
}

/** When nothing is compared, one sentence says why: not analysed yet or encounter set aside. */
export function VoiceStateCard({ view }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    switch (view.verdict) {
        case VoiceComparisonVerdict.Processing:
            return (
                <View style={STYLES.card}>
                    <View style={STYLES.titleRow}>
                        <ActivityIndicator size={18} color={PaperInk.PROGRESS} />
                        <Text style={[STYLES.title, STYLES.titleText]}>{LL.voiceTab.processingTitle()}</Text>
                    </View>
                    <Text style={STYLES.body}>{LL.voiceTab.processingBody()}</Text>
                </View>
            );
        case VoiceComparisonVerdict.Unavailable:
            return (
                <View style={STYLES.card}>
                    <Text style={STYLES.title}>{LL.voiceTab.unavailableTitle()}</Text>
                    <Text style={STYLES.body}>{LL.voiceTab.unavailableBody()}</Text>
                </View>
            );
        case VoiceComparisonVerdict.NotComparable:
            return (
                <View style={[STYLES.card, STYLES.dashed]}>
                    <Text style={STYLES.title}>{LL.voiceTab.notComparableTitle()}</Text>
                    <Text style={STYLES.explanation}>{view.explanation}</Text>
                    <Text style={STYLES.body}>{LL.voiceTab.notComparableHabit()}</Text>
                </View>
            );
    }
}

const STYLES = StyleSheet.create({
    body: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED },
    card: {
        gap: 8,
        padding: 18,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    dashed: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: PaperInk.LINE_BUTTON },
    explanation: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
    title: { fontSize: 19, lineHeight: 26, fontWeight: '600', color: PaperInk.TEXT },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    titleText: { flex: 1 },
});
