import { Lock } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { NavigationBar, PillButton, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import { TypeScale } from '@/theme/TypeScale';
import type { DraftView } from '@/ViewModel/Encounter/Note/Value/DraftView';

interface Props {
    view: DraftView;
    text: string;
    onChangeText?: (text: string) => void;
    onCompare?: () => void;
    onBack?: () => void;
}

/** The therapist's own notes of one encounter: a free text, then the comparison on demand. */
export function DraftScreen({ view, text, onChangeText, onCompare, onBack }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar
                backLabel={LL.encounterScreen.tabSummary()}
                onBack={onBack}
                trailing={<Text style={STYLES.saved}>{LL.encounterNote.saved()}</Text>}
            />
            <View style={STYLES.heading}>
                <Text style={TypeScale.TITLE} accessibilityRole="header">
                    {LL.encounterNote.title()}
                </Text>
                <Text style={STYLES.subtitle}>{view.subtitle}</Text>
            </View>
            <TextInput
                value={text}
                onChangeText={onChangeText}
                multiline
                scrollEnabled={false}
                textAlignVertical="top"
                accessibilityLabel={LL.encounterNote.title()}
                placeholder={LL.encounterNote.placeholder()}
                placeholderTextColor={PaperInk.TEXT_MUTED}
                style={[STYLES.box, Typeface.resolve(STYLES.input)]}
            />
            {view.hasComparison ? (
                <PillButton
                    label={LL.encounterNote.compare()}
                    height={50}
                    isDisabled={text.trim() === ''}
                    onPress={onCompare}
                />
            ) : null}
            <View style={STYLES.foot}>
                <Lock size={14} color={PaperInk.TEXT_MUTED} strokeWidth={2.2} />
                <Text style={STYLES.footnote}>{LL.encounterNote.footnote()}</Text>
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    box: {
        minHeight: 360,
        padding: 16,
        borderRadius: Metric.RADIUS_CARD,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    foot: { flexDirection: 'row', gap: 8, paddingHorizontal: 4 },
    footnote: { flex: 1, fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED },
    heading: { gap: 2, paddingHorizontal: 4 },
    input: { fontSize: 17, lineHeight: 28, color: PaperInk.TEXT },
    saved: { fontSize: 15, color: PaperInk.TEXT_MUTED },
    subtitle: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
});
