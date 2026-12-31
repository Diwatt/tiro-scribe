import { ChevronRight, Pause, Plug } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { ProgressLineKind, type ProgressLine as EncounterProgressLineView } from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';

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
    let mark = <View style={STYLES.ring} />;
    if (line.kind === ProgressLineKind.ConfirmVoice) {
        background = STYLES.confirmVoice;
        ink = STYLES.confirmVoiceInk;
        mark = <Text style={STYLES.question}>?</Text>;
    } else if (line.kind === ProgressLineKind.WaitingForCharge) {
        background = STYLES.waiting;
        ink = STYLES.waitingInk;
        mark = <Plug size={17} color={PaperInk.PENDING_INK} strokeWidth={2.2} />;
    } else if (line.kind === ProgressLineKind.Paused) {
        background = STYLES.paused;
        ink = STYLES.pausedInk;
        mark = <Pause size={16} color={PaperInk.ACCENT_DEEP} strokeWidth={2.8} />;
    }

    return (
        <Pressable
            style={({ pressed }) => [STYLES.line, background, pressed && STYLES.pressed]}
            onPress={() => onPress?.(line)}
            accessibilityRole="button"
        >
            {mark}
            <Text style={[STYLES.text, ink]}>
                <Text style={[STYLES.title, ink]}>{line.title}</Text>
                {line.detail === null ? null : ` · ${line.detail}`}
            </Text>
            <ChevronRight size={15} color={ink.color} strokeWidth={2.4} />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    confirmVoice: { backgroundColor: PaperInk.OCHRE_SOFT },
    confirmVoiceInk: { color: PaperInk.OCHRE_INK },
    line: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 44,
        paddingVertical: 8,
        paddingLeft: 14,
        paddingRight: 12,
        borderRadius: 18,
    },
    paused: { backgroundColor: PaperInk.CHIP },
    pausedInk: { color: PaperInk.ACCENT_DEEP },
    pressed: { opacity: 0.7 },
    question: {
        width: 18,
        height: 18,
        borderRadius: 9,
        overflow: 'hidden',
        backgroundColor: PaperInk.OCHRE,
        color: PaperInk.WHITE,
        fontSize: 12,
        lineHeight: 18,
        fontWeight: '700',
        textAlign: 'center',
    },
    ring: {
        width: 16,
        height: 16,
        borderRadius: 8,
        borderWidth: 2.5,
        borderColor: PaperInk.PROGRESS,
        borderTopColor: PaperInk.CARD,
    },
    running: { backgroundColor: PaperInk.PROGRESS_SOFT },
    runningInk: { color: PaperInk.PROGRESS_INK },
    text: { flex: 1, fontSize: 13, lineHeight: 18 },
    title: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
    waiting: { backgroundColor: PaperInk.PENDING_SOFT },
    waitingInk: { color: PaperInk.PENDING_INK },
});
