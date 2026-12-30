import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { EncounterProgressLineKind, type EncounterProgressLine as EncounterProgressLineView } from '@/ViewModel/Encounter/Sheet/Value/EncounterProgressLine';

interface Props {
    line: EncounterProgressLineView;
    onPress?: (line: EncounterProgressLineView) => void;
}

/** The single line under the encounter title while something remains: the voice
 * to confirm, the analysis running, the charge wait or a pause; the look
 * follows its kind. */
export function EncounterProgressBanner({ line, onPress }: Props): React.JSX.Element {
    let background = STYLES.running;
    let ink = STYLES.runningInk;
    if (line.kind === EncounterProgressLineKind.ConfirmVoice) {
        background = STYLES.confirmVoice;
        ink = STYLES.confirmVoiceInk;
    } else if (line.kind === EncounterProgressLineKind.WaitingForCharge) {
        background = STYLES.waiting;
        ink = STYLES.waitingInk;
    } else if (line.kind === EncounterProgressLineKind.Paused) {
        background = STYLES.paused;
        ink = STYLES.pausedInk;
    }

    return (
        <Pressable
            style={({ pressed }) => [STYLES.line, background, pressed && STYLES.pressed]}
            onPress={() => onPress?.(line)}
            accessibilityRole="button"
        >
            <Text style={[STYLES.title, ink]} numberOfLines={1}>
                {line.title}
            </Text>
            {line.detail === null ? null : (
                <Text style={[STYLES.detail, ink]} numberOfLines={1}>
                    {` · ${line.detail}`}
                </Text>
            )}
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    confirmVoice: { backgroundColor: PaperInk.OCHRE_SOFT },
    confirmVoiceInk: { color: PaperInk.OCHRE_INK },
    detail: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
    line: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 44,
        paddingHorizontal: 14,
        borderRadius: 18,
    },
    paused: { backgroundColor: PaperInk.CHIP },
    pausedInk: { color: PaperInk.ACCENT_DEEP },
    pressed: { opacity: 0.7 },
    running: { backgroundColor: PaperInk.PROGRESS_SOFT },
    runningInk: { color: PaperInk.PROGRESS_INK },
    title: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
    waiting: { backgroundColor: PaperInk.PENDING_SOFT },
    waitingInk: { color: PaperInk.PENDING_INK },
});
