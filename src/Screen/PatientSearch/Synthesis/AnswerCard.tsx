import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { AnswerView } from '@/ViewModel/PatientSearch/Synthesis/Value/AnswerView';
import type { SourceView } from '@/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import { SourceBadge } from './SourceBadge';
import { SourceLink } from './SourceLink';

interface Props {
    view: AnswerView;
    onOpenSource?: (source: SourceView) => void;
}

/** The written answer on the tonal ground, apart from the quotes, with its sources and its caution. */
export function AnswerCard({ view, onOpenSource }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel isTonal style={STYLES.card}>
            <Text style={STYLES.label} accessibilityRole="header">
                {LL.synthesis.answerTitle()}
            </Text>
            {view.sentences.map((sentence) => (
                <View key={`${sentence.sourceNumber}-${sentence.text}`} style={STYLES.sentence}>
                    <Text style={STYLES.text}>{sentence.text}</Text>
                    <SourceBadge number={sentence.sourceNumber} />
                </View>
            ))}
            <View>
                <Text style={[STYLES.label, STYLES.sourcesLabel]}>{LL.synthesis.sources()}</Text>
                {view.sources.map((source) => (
                    <SourceLink key={source.number} source={source} onOpen={onOpenSource} />
                ))}
            </View>
            <Text style={STYLES.disclaimer}>{LL.synthesis.disclaimer()}</Text>
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    card: { gap: 12 },
    disclaimer: {
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE_STRONG,
        fontSize: 13,
        lineHeight: 19,
        color: PaperInk.TEXT_MUTED,
    },
    label: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    sentence: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
    sourcesLabel: { paddingBottom: 6 },
    text: { flexShrink: 1, fontSize: 16, lineHeight: 25, color: PaperInk.TEXT },
});
