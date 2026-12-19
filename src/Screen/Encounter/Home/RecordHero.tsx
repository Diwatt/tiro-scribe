import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    isDisabled: boolean;
    freeSpace: string | null;
    onRecord: () => void;
}

/** The record button: the tab's primary action. */
export function RecordHero({ isDisabled, freeSpace, onRecord }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Pressable
            onPress={onRecord}
            disabled={isDisabled}
            accessibilityRole="button"
            accessibilityLabel={LL.homeScreen.start()}
            style={({ pressed }) => [STYLES.hero, pressed && STYLES.heroPressed, isDisabled && STYLES.dimmed]}
        >
            {({ pressed }) => (
                <>
                    <View style={[STYLES.recordOuter, pressed && STYLES.recordOuterPressed]}>
                        <View style={[STYLES.recordDot, pressed && STYLES.recordDotPressed]} />
                    </View>
                    <View style={STYLES.texts}>
                        <Text style={STYLES.heroTitle}>{LL.homeScreen.start()}</Text>
                        <Text style={STYLES.heroDetail}>
                            {freeSpace
                                ? `${LL.homeScreen.startDetail()} · ${freeSpace}`
                                : LL.homeScreen.startDetail()}
                        </Text>
                    </View>
                </>
            )}
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    dimmed: { opacity: 0.6 },
    hero: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 18,
        padding: 22,
        borderRadius: Metric.RADIUS_HERO,
        backgroundColor: PaperInk.INK,
        shadowColor: PaperInk.INK,
        shadowOpacity: 0.28,
        shadowRadius: 15,
        shadowOffset: { width: 0, height: 14 },
        elevation: 6,
    },
    heroDetail: { fontSize: 13, lineHeight: 18, color: PaperInk.LINE_STRONG },
    heroPressed: { backgroundColor: PaperInk.INK_PRESSED, transform: [{ scale: 0.98 }], shadowOpacity: 0.16 },
    heroTitle: { fontSize: 21, fontWeight: '700', letterSpacing: -0.2, color: PaperInk.WHITE },
    recordDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: PaperInk.RECORD },
    recordDotPressed: { width: 34, height: 34, borderRadius: 17 },
    recordOuter: {
        width: 84,
        height: 84,
        borderRadius: 42,
        backgroundColor: PaperInk.CARD,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 6,
        borderColor: 'rgba(255,255,255,0.16)',
    },
    recordOuterPressed: { borderColor: 'rgba(217,58,43,0.45)' },
    texts: { flex: 1, gap: 4 },
});
