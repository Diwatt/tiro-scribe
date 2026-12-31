import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import type { RecordHeroView } from '@/ViewModel/Home/Value/RecordHeroView';

interface Props {
    view: RecordHeroView;
    onRecord: () => void;
}

/** The record button: the tab's primary action, or the reason recording stays blocked. */
export function RecordHero({ view, onRecord }: Props): React.JSX.Element {
    const isLocked = view.isLocked;

    return (
        <Pressable
            onPress={isLocked ? undefined : onRecord}
            disabled={isLocked}
            accessibilityRole="button"
            accessibilityLabel={view.title}
            accessibilityState={{ disabled: isLocked }}
            style={({ pressed }) => [
                STYLES.hero,
                isLocked ? STYLES.heroLocked : [STYLES.heroActive, pressed && STYLES.heroPressed],
            ]}
        >
            {({ pressed }) => (
                <>
                    <View
                        style={[
                            STYLES.recordOuter,
                            isLocked
                                ? STYLES.recordOuterLocked
                                : [STYLES.recordOuterActive, pressed && STYLES.recordOuterPressed],
                        ]}
                    >
                        <View
                            style={
                                isLocked
                                    ? STYLES.recordDotLocked
                                    : [STYLES.recordDotActive, pressed && STYLES.recordDotPressed]
                            }
                        />
                    </View>
                    <View style={STYLES.texts}>
                        <Text style={isLocked ? STYLES.heroTitleLocked : STYLES.heroTitle}>{view.title}</Text>
                        <Text style={isLocked ? STYLES.heroDetailLocked : STYLES.heroDetail}>{view.detail}</Text>
                    </View>
                </>
            )}
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    hero: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 18,
        padding: 22,
        borderRadius: Metric.RADIUS_HERO,
    },
    heroActive: {
        backgroundColor: PaperInk.INK,
        shadowColor: PaperInk.INK,
        shadowOpacity: 0.28,
        shadowRadius: 15,
        shadowOffset: { width: 0, height: 14 },
        elevation: 6,
    },
    heroDetail: { fontSize: 13, lineHeight: 18, color: PaperInk.LINE_STRONG },
    heroDetailLocked: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    heroLocked: { borderWidth: 1, borderColor: PaperInk.TRACK, backgroundColor: PaperInk.HERO_LOCKED },
    heroPressed: { backgroundColor: PaperInk.INK_PRESSED, transform: [{ scale: 0.98 }], shadowOpacity: 0.16 },
    heroTitle: { fontSize: 21, fontWeight: '700', letterSpacing: -0.2, color: PaperInk.WHITE },
    heroTitleLocked: { fontSize: 21, fontWeight: '700', letterSpacing: -0.2, color: PaperInk.TEXT },
    recordDotActive: { width: 30, height: 30, borderRadius: 15, backgroundColor: PaperInk.RECORD },
    recordDotLocked: { width: 30, height: 30, borderRadius: 15, backgroundColor: PaperInk.CHEVRON_SOFT },
    recordDotPressed: { width: 34, height: 34, borderRadius: 17 },
    recordOuter: {
        width: 84,
        height: 84,
        borderRadius: 42,
        backgroundColor: PaperInk.CARD,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 6,
    },
    recordOuterActive: { borderColor: 'rgba(255,255,255,0.16)' },
    recordOuterLocked: { borderColor: PaperInk.CARD },
    recordOuterPressed: { borderColor: 'rgba(217,58,43,0.45)' },
    texts: { flex: 1, gap: 6 },
});
