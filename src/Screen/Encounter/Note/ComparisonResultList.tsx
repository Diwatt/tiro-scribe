import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { ComparisonResultView } from '@/ViewModel/Encounter/Note/Value/ComparisonResultView';
import { SaidPassageCard } from './SaidPassageCard';

interface Props {
    view: ComparisonResultView;
    onOpen?: (startMs: number) => void;
    onAdd?: (startMs: number) => void;
}

/** The three groups in a fixed order, each with its count; an empty group is left out. */
export function ComparisonResultList({ view, onOpen, onAdd }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <>
            {view.saidOnly.length === 0 ? null : (
                <SectionLabel label={LL.noteComparison.saidOnly()} detail={String(view.saidOnly.length)} />
            )}
            {view.saidOnly.map((passage) => (
                <SaidPassageCard key={passage.startMs} passage={passage} onOpen={onOpen} onAdd={onAdd} />
            ))}
            {view.notedOnly.length === 0 ? null : (
                <>
                    <SectionLabel label={LL.noteComparison.notedOnly()} detail={String(view.notedOnly.length)} />
                    <Panel isPadded={false}>
                        {view.notedOnly.map((line, index) => (
                            // biome-ignore lint/suspicious/noArrayIndexKey: two lines of the notes may be equal
                            <Text key={index} style={[STYLES.line, index > 0 && STYLES.divided]}>
                                {line}
                            </Text>
                        ))}
                    </Panel>
                    <Text style={[STYLES.note, STYLES.close]}>{LL.noteComparison.notedOnlyNote()}</Text>
                </>
            )}
            {view.matched.length === 0 ? null : (
                <>
                    <SectionLabel label={LL.noteComparison.matched()} detail={String(view.matched.length)} />
                    <Panel isPadded={false}>
                        {view.matched.map((matched, index) => (
                            <View key={matched.detail} style={[STYLES.matched, index > 0 && STYLES.divided]}>
                                <Text style={STYLES.matchedNote}>{matched.note}</Text>
                                <Text style={STYLES.detail}>{matched.detail}</Text>
                            </View>
                        ))}
                    </Panel>
                </>
            )}
            <Text style={STYLES.note}>{LL.noteComparison.footnote()}</Text>
        </>
    );
}

const STYLES = StyleSheet.create({
    close: { marginTop: -4 },
    detail: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    divided: { borderTopWidth: 1, borderTopColor: PaperInk.LINE },
    line: { paddingVertical: 14, paddingHorizontal: 16, fontSize: 16, lineHeight: 22, color: PaperInk.TEXT },
    matched: { gap: 3, paddingVertical: 12, paddingHorizontal: 16 },
    matchedNote: { fontSize: 16, color: PaperInk.TEXT },
    note: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
});
