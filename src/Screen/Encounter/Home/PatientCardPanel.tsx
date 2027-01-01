import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { HomePatientCard } from '@/ViewModel/Home/Value/HomePatientCard';
import { HomePatientCardKind } from '@/ViewModel/Home/Value/HomePatientCardKind';

interface Props {
    card: HomePatientCard;
    onIdentify: (encounterId: string) => void;
}

/** The home's subject card: an ochre block for a provisional voice waiting for
 * confirmation, a soft one for a confirmed subject still missing its name. */
export function PatientCardPanel({ card, onIdentify }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isNewVoice = card.kind === HomePatientCardKind.NewVoice;
    const title = isNewVoice ? LL.homeSubjectCard.newVoiceTitle() : LL.homeSubjectCard.nameTitle();
    const actionLabel = isNewVoice ? LL.homeSubjectCard.identify() : LL.homeSubjectCard.name();

    return (
        <Pressable
            onPress={() => onIdentify(card.encounterId)}
            accessibilityRole="button"
            style={({ pressed }) => [isNewVoice ? STYLES.ochreCard : STYLES.softCard, pressed && STYLES.pressed]}
        >
            <View style={STYLES.head}>
                <Text style={STYLES.date}>{card.dateLabel}</Text>
                <Text style={[STYLES.title, isNewVoice && STYLES.ochreInk]}>{title}</Text>
            </View>
            {card.excerpt === '' ? null : (
                <Text style={STYLES.excerpt} numberOfLines={2}>
                    {card.excerpt}
                </Text>
            )}
            {isNewVoice && card.closestPatientName !== null ? (
                <Text style={STYLES.closest}>
                    {LL.homeSubjectCard.newVoiceClosest({ name: card.closestPatientName })}
                </Text>
            ) : null}
            <PillButton
                label={actionLabel}
                kind={isNewVoice ? ButtonKind.Primary : ButtonKind.Outline}
                height={48}
                onPress={() => onIdentify(card.encounterId)}
            />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    closest: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    date: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    excerpt: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_READING },
    head: { gap: 2 },
    ochreCard: {
        gap: 12,
        padding: 16,
        borderRadius: 26,
        borderWidth: 2,
        borderColor: PaperInk.OCHRE,
        backgroundColor: PaperInk.CARD,
    },
    ochreInk: { color: PaperInk.OCHRE_INK },
    pressed: { backgroundColor: PaperInk.PAPER },
    softCard: {
        gap: 12,
        padding: 16,
        borderRadius: 26,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    title: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
