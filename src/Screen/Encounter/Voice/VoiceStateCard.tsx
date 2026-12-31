import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import type { NotComparableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/NotComparableVoiceView';
import type { ProcessingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ProcessingVoiceView';
import type { UnavailableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/UnavailableVoiceView';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';

interface Props {
    view: BuildingVoiceView | NotComparableVoiceView | ProcessingVoiceView | UnavailableVoiceView;
}

/** When nothing is compared, one sentence says why: not analysed yet, habit still learned, or encounter set aside. */
export function VoiceStateCard({ view }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    switch (view.verdict) {
        case VoiceComparisonVerdict.Processing:
            return (
                <View style={STYLES.card}>
                    <Text style={STYLES.title}>{LL.voiceTab.processingTitle()}</Text>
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
        case VoiceComparisonVerdict.Building:
            return (
                <View style={STYLES.card}>
                    <Text style={STYLES.title}>{LL.voiceTab.buildingTitle()}</Text>
                    <View
                        style={STYLES.steps}
                        accessible
                        accessibilityLabel={LL.voiceTab.buildingProgress({
                            current: view.nbComparableEncounters,
                            total: view.nbRequiredEncounters,
                        })}
                    >
                        {Array.from({ length: view.nbRequiredEncounters }, (_, index) => (
                            <View
                                // biome-ignore lint/suspicious/noArrayIndexKey: steps are positional and never reordered
                                key={index}
                                style={[STYLES.step, index < view.nbComparableEncounters && STYLES.stepDone]}
                            />
                        ))}
                    </View>
                    <Text style={STYLES.body}>
                        {view.getNbMissing() === 1
                            ? LL.voiceTab.buildingBodyOne()
                            : LL.voiceTab.buildingBody({ missing: view.getNbMissing() })}
                    </Text>
                </View>
            );
        case VoiceComparisonVerdict.NotComparable:
            return (
                <View style={[STYLES.card, STYLES.dashed]}>
                    <Text style={STYLES.title}>{LL.voiceTab.notComparableTitle()}</Text>
                    {view.issues.map((issue) => (
                        <Text key={issue.issue} style={STYLES.issue}>
                            {issue.label}
                        </Text>
                    ))}
                    <Text style={STYLES.body}>{LL.voiceTab.notComparableBody()}</Text>
                </View>
            );
    }
}

const STYLES = StyleSheet.create({
    body: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    card: {
        gap: 10,
        padding: 18,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    dashed: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: PaperInk.LINE_BUTTON },
    issue: { fontSize: 15, lineHeight: 21, fontWeight: '500', color: PaperInk.TEXT },
    step: { flex: 1, height: 6, borderRadius: 3, backgroundColor: PaperInk.TRACK },
    stepDone: { backgroundColor: PaperInk.INK },
    steps: { flexDirection: 'row', gap: 4 },
    title: { fontSize: 19, lineHeight: 26, fontWeight: '600', color: PaperInk.TEXT },
});
