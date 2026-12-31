import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';

interface Props {
    quote: string;
}

/** A quote cut at four lines with its read-more action. The full height is
 * measured on the first layout; the open state is pure view state. */
export function PatientPassageQuote({ quote }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const [nbLines, setNbLines] = useState<number | null>(null);
    const [isOpen, setIsOpen] = useState(false);
    const isCut = !isOpen && nbLines !== null && nbLines > PassageView.NB_COLLAPSED_LINES;

    return (
        <>
            <Text
                style={STYLES.quote}
                numberOfLines={isCut ? PassageView.NB_COLLAPSED_LINES : undefined}
                onTextLayout={(event) => {
                    if (nbLines === null) {
                        setNbLines(event.nativeEvent.lines.length);
                    }
                }}
            >
                {quote}
            </Text>
            {isCut ? (
                <Pressable
                    onPress={() => setIsOpen(true)}
                    accessibilityRole="button"
                    hitSlop={12}
                    style={STYLES.readMore}
                >
                    <Text style={STYLES.readMoreLabel}>{LL.subjectSearch.readMore()}</Text>
                </Pressable>
            ) : null}
        </>
    );
}

const STYLES = StyleSheet.create({
    quote: { fontSize: 16, lineHeight: 23, color: PaperInk.TEXT_READING },
    readMore: { alignSelf: 'flex-start' },
    readMoreLabel: { fontSize: 14, fontWeight: '600', color: PaperInk.INK },
});
