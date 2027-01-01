import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { SearchResultQuote } from '@/ViewModel/PatientSearch/Value/SearchResultQuote';

interface Props {
    quote: SearchResultQuote;
}

/** A passage quote: the window around its matched words, the whole passage on demand. */
export function SearchResultText({ quote }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const [isOpen, setIsOpen] = useState(false);
    const segments = quote.getSegments(isOpen);

    return (
        <>
            <Text style={STYLES.quote}>
                {segments.map((segment, index) =>
                    segment.isMatch ? (
                        <Text key={`match-${index}`} style={STYLES.match}>
                            {segment.text}
                        </Text>
                    ) : (
                        segment.text
                    ),
                )}
            </Text>
            {quote.hasMore && !isOpen ? (
                <Pressable
                    onPress={() => setIsOpen(true)}
                    accessibilityRole="button"
                    hitSlop={12}
                    style={STYLES.readMore}
                >
                    <Text style={STYLES.readMoreLabel}>{LL.patientSearch.readMore()}</Text>
                </Pressable>
            ) : null}
        </>
    );
}

const STYLES = StyleSheet.create({
    match: { fontWeight: '700' },
    quote: { fontSize: 16, lineHeight: 23, color: PaperInk.TEXT_READING },
    readMore: { alignSelf: 'flex-start' },
    readMoreLabel: { fontSize: 14, fontWeight: '600', color: PaperInk.INK },
});
