import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { VoiceSetAsideRow } from './VoiceSetAsideRow';

interface Props {
    view: BuildingVoiceView;
    onOpenHistory?: () => void;
}

/** How far the usual voice is learned: one segment per encounter needed, and the ones that do not count. */
export function VoiceLearningCard({ view, onOpenHistory }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel isPadded={false} style={STYLES.card}>
            <View style={STYLES.content}>
                <Text style={STYLES.title} accessibilityRole="header">
                    {LL.voiceTab.buildingTitle()}
                </Text>
                <View style={STYLES.steps} accessible accessibilityLabel={view.progressLabel}>
                    {Array.from({ length: view.nbRequiredEncounters }, (_, index) => (
                        <View
                            // biome-ignore lint/suspicious/noArrayIndexKey: steps are positional and never reordered
                            key={index}
                            style={[STYLES.step, index < view.nbComparableEncounters && STYLES.stepDone]}
                        />
                    ))}
                </View>
                <Text style={STYLES.body}>{view.body}</Text>
            </View>
            {view.setAside === null ? null : <VoiceSetAsideRow view={view.setAside} onPress={onOpenHistory} />}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    body: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
    card: { borderRadius: 22 },
    content: { gap: 12, padding: 18 },
    step: { flex: 1, height: 6, borderRadius: 3, backgroundColor: PaperInk.TRACK },
    stepDone: { backgroundColor: PaperInk.INK },
    steps: { flexDirection: 'row', gap: 4 },
    title: { fontSize: 19, lineHeight: 26, fontWeight: '600', color: PaperInk.TEXT },
});
