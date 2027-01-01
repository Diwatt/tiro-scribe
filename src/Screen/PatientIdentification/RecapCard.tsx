import type React from 'react';
import { StyleSheet } from 'react-native';
import { Panel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    paragraphs: readonly string[];
}

/** What was said in the encounter: the context that helps recognise whose voice it is. */
export function RecapCard({ paragraphs }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel style={STYLES.card}>
            <Text style={STYLES.label}>{LL.patientIdentification.said()}</Text>
            {paragraphs.length === 0 ? (
                <Text style={TypeScale.CAPTION}>{LL.patientIdentification.summaryMissing()}</Text>
            ) : (
                paragraphs.map((paragraph) => (
                    <Text key={paragraph} style={STYLES.paragraph}>
                        {paragraph}
                    </Text>
                ))
            )}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    card: { gap: 6 },
    label: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    paragraph: { fontSize: 15, lineHeight: 22, color: PaperInk.TEXT_READING },
});
