import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceWording } from '@/ViewModel/Encounter/Sheet/Voice/VoiceWording';

interface Props {
    level: VoiceGapLevel;
    isLarge?: boolean;
}

/** Three-step reading scale of a gap (slight, clear, strong), with its word. */
export function VoiceGapScale({ level, isLarge = false }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const levelName = VoiceWording.getLevelName(LL, level);

    return (
        <View style={STYLES.row} accessible accessibilityLabel={LL.voiceTab.levelLabel({ level: levelName })}>
            <View style={STYLES.steps}>
                {[1, 2, 3].map((step) => (
                    <View key={step} style={[STYLES.step, isLarge && STYLES.stepLarge, level >= step && STYLES.on]} />
                ))}
            </View>
            <Text style={[STYLES.word, isLarge && STYLES.wordLarge]}>{levelName}</Text>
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
