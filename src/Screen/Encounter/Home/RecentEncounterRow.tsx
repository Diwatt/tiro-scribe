import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { PatientColor } from '@/theme/PatientColor';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';

interface Props {
    encounter: EncounterPreviewView;
    onPress: () => void;
}

/** One recent encounter: subject avatar and name in the subject's color, date, excerpt, out-of-habit badge. */
export function RecentEncounterRow({ encounter, onPress }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const patientColor = encounter.patientKey === '' ? null : PatientColor.of(encounter.patientKey);

    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
        >
            <Text style={[STYLES.avatar, patientColor === null ? STYLES.avatarUnknown : patientColor.getAvatarStyle()]}>{encounter.patientInitial}</Text>
            <View style={STYLES.texts}>
                <View style={STYLES.head}>
                    <Text style={[STYLES.name, { color: patientColor?.foreground ?? PaperInk.TEXT_MUTED }]} numberOfLines={1}>
                        {encounter.patientName}
                    </Text>
                    <Text style={STYLES.when}>{encounter.when}</Text>
                </View>
                <Text style={STYLES.excerpt} numberOfLines={1}>
                    {encounter.excerpt}
                </Text>
                {encounter.badge.isAnalysisInProgress ? (
                    <View style={[STYLES.badge, STYLES.badgeProgress]}>
                        <View style={[STYLES.badgeDot, STYLES.badgeDotProgress]} />
                        <Text style={[STYLES.badgeText, STYLES.badgeTextProgress]}>
                            {LL.homeScreen.analysisInProgress()}
                        </Text>
                    </View>
                ) : encounter.badge.nbOutOfHabit > 0 ? (
                    <View style={STYLES.badge}>
                        <View style={STYLES.badgeDot} />
                        <Text style={STYLES.badgeText}>
                            {LL.homeScreen.outOfHabit({ count: encounter.badge.nbOutOfHabit })}
                        </Text>
                    </View>
                ) : null}
            </View>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        overflow: 'hidden',
        fontSize: 13,
        fontWeight: '700',
        textAlign: 'center',
        lineHeight: 40,
    },
    avatarUnknown: { backgroundColor: PaperInk.CHIP, color: PaperInk.TEXT_MUTED },
    badge: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginTop: 4,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 10,
        backgroundColor: PaperInk.OCHRE_SOFT,
    },
    badgeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: PaperInk.OCHRE },
    badgeDotProgress: { backgroundColor: PaperInk.PROGRESS },
    badgeProgress: { backgroundColor: PaperInk.PROGRESS_SOFT },
    badgeText: { fontSize: 11, fontWeight: '700', color: PaperInk.OCHRE_INK },
    badgeTextProgress: { color: PaperInk.PROGRESS_INK },
    excerpt: { fontSize: 14, color: PaperInk.TEXT_MUTED },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
    name: { flexShrink: 1, fontSize: 16, fontWeight: '700' },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 68,
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 10,
    },
    texts: { flex: 1, minWidth: 0, gap: 3 },
    when: { fontSize: 13, color: PaperInk.TEXT_MUTED },
});
