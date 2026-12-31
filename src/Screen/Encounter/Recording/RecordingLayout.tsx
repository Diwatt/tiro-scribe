import { MicOff, Pause, Play } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ButtonKind, PillButton, SlideToConfirm, Text } from '@/Components';
import type { Event } from '@/Core/Event';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import type { VoiceLevelView } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelView';
import { VoiceLevelCircle } from './VoiceLevelCircle';
import { VoiceLevelIndicator } from './VoiceLevelIndicator';

interface Props {
    elapsed: string;
    startedAt: string;
    isPaused: boolean;
    voiceLevel: VoiceLevelView;
    error?: string | null;
    voiceMotion?: Event<number> | null;
    initialVoiceMotionRatio?: number;
    onTogglePause?: () => void;
    onOpenSettings?: () => void;
    onStop: () => void;
}

/** Full-screen dark recording view: the voice circles around the timer, the level reading, pause, slide to end, or the microphone refusal. */
export function RecordingLayout({
    elapsed,
    startedAt,
    isPaused,
    voiceLevel,
    error = null,
    voiceMotion = null,
    initialVoiceMotionRatio = 0,
    onTogglePause,
    onOpenSettings,
    onStop,
}: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const insets = useSafeAreaInsets();
    const PauseIcon = isPaused ? Play : Pause;

    if (error !== null) {
        return (
            <View style={[STYLES.root, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}>
                <View style={STYLES.center}>
                    <MicOff size={36} color={PaperInk.NIGHT_TEXT_MUTED} strokeWidth={1.8} />
                    <Text style={STYLES.errorText} accessibilityRole="alert">
                        {error}
                    </Text>
                </View>
                <PillButton kind={ButtonKind.Light} label={LL.recording.openSettings()} onPress={onOpenSettings} />
            </View>
        );
    }

    return (
        <View style={[STYLES.root, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}>
            <View style={STYLES.badge}>
                <View style={[STYLES.dot, isPaused && STYLES.dotPaused]} />
                <Text style={STYLES.badgeText}>{LL.recording.badge()}</Text>
            </View>
            <View style={STYLES.center}>
                <View style={STYLES.circleStage}>
                    <VoiceLevelCircle
                        reading={voiceLevel}
                        voiceMotion={voiceMotion}
                        initialMotionRatio={initialVoiceMotionRatio}
                    />
                    <View style={STYLES.timerOverlay} pointerEvents="none">
                        <Text style={TypeScale.TIMER} accessibilityRole="timer">
                            {elapsed}
                        </Text>
                        <Text style={STYLES.since}>{LL.recording.since({ time: startedAt })}</Text>
                    </View>
                </View>
                <VoiceLevelIndicator reading={voiceLevel} />
            </View>
            <View style={STYLES.controls}>
                <Pressable onPress={onTogglePause} accessibilityRole="button" style={STYLES.pause}>
                    <PauseIcon size={16} color={PaperInk.NIGHT_TEXT} fill={PaperInk.NIGHT_TEXT} />
                    <Text style={STYLES.pauseText}>{isPaused ? LL.recording.resume() : LL.recording.pause()}</Text>
                </Pressable>
                <View style={STYLES.slider}>
                    <SlideToConfirm label={LL.recording.slide()} onConfirm={onStop} />
                </View>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    badge: {
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 18,
        backgroundColor: 'rgba(255,255,255,0.07)',
    },
    badgeText: { fontSize: 13, fontWeight: '600', color: PaperInk.NIGHT_TEXT_SOFT },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24 },
    circleStage: { alignSelf: 'stretch', aspectRatio: 1, marginHorizontal: -24 },
    controls: { alignItems: 'center', gap: 18 },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: PaperInk.RECORD },
    dotPaused: { backgroundColor: PaperInk.OCHRE_ON_DARK },
    errorText: { maxWidth: 280, textAlign: 'center', fontSize: 16, lineHeight: 22, color: PaperInk.NIGHT_TEXT },
    pause: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 48,
        paddingHorizontal: 22,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.18)',
        backgroundColor: 'rgba(255,255,255,0.06)',
    },
    pauseText: { fontSize: 15, fontWeight: '600', color: PaperInk.NIGHT_TEXT },
    root: { flex: 1, paddingHorizontal: 24, backgroundColor: PaperInk.NIGHT },
    since: { fontSize: 13, color: PaperInk.NIGHT_TEXT_MUTED, marginTop: 6 },
    slider: { alignSelf: 'stretch' },
    timerOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
