import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { HabitProgressView } from '@/ViewModel/Voice/History/Value/HabitProgressView';

interface Props {
    progress: HabitProgressView;
}

/** One small segment per encounter needed to know the habit, and how many are missing. */
export function VoiceHabitProgress({ progress }: Props): React.JSX.Element {
    return (
        <View style={STYLES.progress}>
            <View style={STYLES.steps} accessible accessibilityLabel={progress.progressLabel}>
                {Array.from({ length: progress.nbRequiredEncounters }, (_, index) => (
                    <View
                        // biome-ignore lint/suspicious/noArrayIndexKey: steps are positional and never reordered
                        key={index}
                        style={[STYLES.step, index < progress.nbComparableEncounters && STYLES.stepDone]}
                    />
                ))}
            </View>
            <Text style={STYLES.label}>{progress.missingLabel}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    label: { flex: 1, fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    progress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
    step: { width: 16, height: 5, borderRadius: 3, backgroundColor: PaperInk.TRACK },
    stepDone: { backgroundColor: PaperInk.INK },
    steps: { flexDirection: 'row', gap: 3 },
});
