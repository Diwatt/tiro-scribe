import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Panel, PillButton, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import type { LaunchView } from '@/ViewModel/PatientSearch/Synthesis/Value/LaunchView';

interface Props {
    view: LaunchView;
    onLaunch?: () => void;
    onUseSummaries?: () => void;
}

/** What would be summarised and from which sources, before anything runs. */
export function LaunchCard({ view, onLaunch, onUseSummaries }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel isTonal style={[STYLES.card, view.canUseSummaries && STYLES.withAlternative]}>
            <View style={STYLES.texts}>
                <Text style={STYLES.title}>{view.title}</Text>
                <Text style={STYLES.basis}>{view.basisLabel}</Text>
            </View>
            <View style={STYLES.actions}>
                <PillButton label={LL.synthesis.launch()} height={Metric.PILL_IN_CARD_HEIGHT} onPress={onLaunch} />
                <Text style={STYLES.duration}>{LL.synthesis.duration()}</Text>
            </View>
            {view.canUseSummaries ? (
                <Pressable onPress={onUseSummaries} accessibilityRole="button" style={STYLES.alternative}>
                    <Text style={STYLES.alternativeLabel}>{LL.synthesis.useSummaries()}</Text>
                    <ChevronRight size={16} color={PaperInk.CHEVRON} strokeWidth={2.4} />
                </Pressable>
            ) : null}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    alternative: {
        minHeight: Metric.TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE_STRONG,
    },
    alternativeLabel: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
    basis: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
    card: { gap: 12 },
    duration: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    texts: { gap: 4 },
    title: { fontSize: 17, lineHeight: 23, fontWeight: '600', color: PaperInk.TEXT },
    withAlternative: { paddingBottom: 6 },
});
