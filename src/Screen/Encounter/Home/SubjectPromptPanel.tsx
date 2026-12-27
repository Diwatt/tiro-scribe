import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import type { HomeSubjectPrompt } from '@/State/Home/Value/HomeSubjectPrompt';
import { HomeSubjectPromptKind } from '@/State/Home/Value/HomeSubjectPromptKind';

interface Props {
    prompt: HomeSubjectPrompt;
    onIdentify: (encounterId: string) => void;
}

/** The home's subject card: an ochre block for a provisional voice waiting for
 * confirmation, a soft one for the first subject waiting for its symbol. */
export function SubjectPromptPanel({ prompt, onIdentify }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isNewVoice = prompt.kind === HomeSubjectPromptKind.NewVoice;
    const title = isNewVoice ? LL.homeSubjectPrompt.newVoiceTitle() : LL.homeSubjectPrompt.nameTitle();
    const actionLabel = isNewVoice ? LL.homeSubjectPrompt.identify() : LL.homeSubjectPrompt.name();

    return (
        <Pressable
            onPress={() => onIdentify(prompt.encounterId)}
            accessibilityRole="button"
            style={({ pressed }) => [isNewVoice ? STYLES.ochreCard : STYLES.softCard, pressed && STYLES.pressed]}
        >
            <View style={STYLES.head}>
                <Text style={STYLES.title}>{title}</Text>
                <Text style={[STYLES.date, isNewVoice ? STYLES.ochreInk : STYLES.mutedInk]}>{prompt.dateLabel}</Text>
            </View>
            {prompt.excerpt === '' ? null : (
                <Text style={STYLES.excerpt} numberOfLines={2}>
                    {prompt.excerpt}
                </Text>
            )}
            {isNewVoice && prompt.closestPatientName !== null ? (
                <Text style={STYLES.closest}>
                    {LL.homeSubjectPrompt.newVoiceClosest({ name: prompt.closestPatientName })}
                </Text>
            ) : null}
            <PillButton
                label={actionLabel}
                kind={isNewVoice ? ButtonKind.Primary : ButtonKind.Outline}
                height={Metric.PILL_IN_CARD_HEIGHT}
                onPress={() => onIdentify(prompt.encounterId)}
            />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    closest: { fontSize: 13, lineHeight: 18, color: PaperInk.OCHRE_INK },
    date: { fontSize: 13 },
    excerpt: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_READING },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
    mutedInk: { color: PaperInk.TEXT_MUTED },
    ochreCard: {
        gap: 8,
        padding: 16,
        borderRadius: Metric.RADIUS_CARD,
        borderWidth: 2,
        borderColor: PaperInk.OCHRE,
        backgroundColor: PaperInk.CARD,
    },
    ochreInk: { color: PaperInk.OCHRE_INK },
    pressed: { backgroundColor: PaperInk.PAPER },
    softCard: {
        gap: 8,
        padding: 16,
        borderRadius: Metric.RADIUS_CARD,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    title: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
