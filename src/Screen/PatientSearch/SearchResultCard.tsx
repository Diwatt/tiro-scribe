import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Tag, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { SearchResultView } from '@/ViewModel/PatientSearch/Value/SearchResultView';
import { SearchResultText } from './SearchResultText';

interface Props {
    passage: SearchResultView;
    isDateShown?: boolean;
    onOpen?: (passage: SearchResultView) => void;
}

/** One passage: date, speaker, how it matched, its quote, then the way into the encounter. */
export function SearchResultCard({ passage, isDateShown = true, onOpen }: Props): React.JSX.Element {
    const origins = [isDateShown ? passage.dateLabel : null, passage.speakerLabel].filter(
        (label) => label !== null && label !== '',
    );

    return (
        <View style={STYLES.card}>
            <View style={STYLES.content}>
                <View style={STYLES.head}>
                    <Text style={STYLES.origin}>{origins.join(' · ')}</Text>
                    {passage.isExactMatch ? (
                        <Tag label={passage.badgeLabel} tone={Tone.Accent} />
                    ) : (
                        <Text style={STYLES.nearMeaning}>{passage.badgeLabel}</Text>
                    )}
                </View>
                <SearchResultText quote={passage.quote} />
            </View>
            {onOpen === undefined ? null : (
                <Pressable
                    onPress={() => onOpen(passage)}
                    accessibilityRole="button"
                    style={({ pressed }) => [STYLES.open, pressed && STYLES.pressed]}
                >
                    <Text style={STYLES.openLabel}>{passage.openLabel}</Text>
                    <ChevronRight size={16} color={PaperInk.CHEVRON} strokeWidth={2.4} />
                </Pressable>
            )}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        borderRadius: 18,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    content: { gap: 8, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 12 },
    head: { minHeight: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    nearMeaning: { fontSize: 12, color: PaperInk.TEXT_MUTED },
    open: {
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
    },
    openLabel: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT, fontVariant: ['tabular-nums'] },
    origin: { flex: 1, fontSize: 13, fontWeight: '600', color: PaperInk.TEXT },
    pressed: { backgroundColor: PaperInk.PAPER },
});
