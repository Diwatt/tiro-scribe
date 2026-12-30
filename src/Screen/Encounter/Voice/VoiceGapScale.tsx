import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { VoiceGapView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapView';

interface Props {
    gap: VoiceGapView;
    isLarge?: boolean;
}

/** Three-step reading scale of a gap (slight, clear, strong), with its word. */
export function VoiceGapScale({ gap, isLarge = false }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.row} accessible accessibilityLabel={LL.voiceTab.levelLabel({ level: gap.name })}>
            <View style={STYLES.steps}>
                {[1, 2, 3].map((step) => (
                    <View
                        key={step}
                        style={[STYLES.step, isLarge && STYLES.stepLarge, gap.level >= step && STYLES.on]}
                    />
                ))}
            </View>
            <Text style={[STYLES.word, isLarge && STYLES.wordLarge]}>{gap.name}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    on: { backgroundColor: PaperInk.OCHRE },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    step: { width: 14, height: 6, borderRadius: 3, backgroundColor: PaperInk.OCHRE_LINE },
    stepLarge: { width: 16, height: 7, borderRadius: 4 },
    steps: { flexDirection: 'row', gap: 3 },
    word: { fontSize: 12, fontWeight: '600', color: PaperInk.OCHRE_INK },
    wordLarge: { fontSize: 13 },
});
