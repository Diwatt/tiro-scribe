import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GroupedList, NavigationBar, PillButton, ScreenFrame, SearchField, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import type { SubjectAskView } from '@/ViewModel/SubjectSearch/Value/SubjectAskView';
import type { SubjectPreparationView } from '@/ViewModel/SubjectSearch/Value/SubjectPreparationView';
import { SubjectPreparationNotice } from './SubjectPreparationNotice';

interface Props {
    view: SubjectAskView;
    question: string;
    preparation?: SubjectPreparationView | null;
    onChangeQuestion?: (text: string) => void;
    onAsk?: () => void;
    onPickExample?: (example: string) => void;
    onBack?: () => void;
}

/** Subject search entry (G4): free question field, two tappable examples and
 * the on-device note. Clinical theme bars stay out until the MDR review. */
export function SubjectAskScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.shell.back()} onBack={props.onBack} />
            <View style={STYLES.heading}>
                <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                    {props.view.title}
                </Text>
                <Text style={TypeScale.CAPTION}>{props.view.subtitle}</Text>
            </View>
            {props.preparation === null || props.preparation === undefined ? null : (
                <SubjectPreparationNotice reading={props.preparation} />
            )}
            <SearchField
                placeholder={props.view.placeholder}
                value={props.question}
                onChangeText={props.onChangeQuestion}
                onSubmitEditing={props.onAsk}
            />
            <PillButton
                label={props.view.searchActionLabel}
                onPress={props.onAsk}
                isDisabled={!props.view.isSearchEnabled(props.question)}
            />
            <SectionLabel label={props.view.examplesLabel} />
            <GroupedList>
                {props.view.examples.map((example) => (
                    <Pressable
                        key={example}
                        onPress={() => props.onPickExample?.(example)}
                        accessibilityRole="button"
                        style={({ pressed }) => [STYLES.example, pressed && STYLES.pressed]}
                    >
                        <Text style={STYLES.exampleText}>{example}</Text>
                        <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
                    </Pressable>
                ))}
            </GroupedList>
            <Text style={STYLES.note}>{props.view.privacyNote}</Text>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    example: {
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    exampleText: { flex: 1, fontSize: 15, lineHeight: 21, color: PaperInk.TEXT },
    heading: { gap: 4, paddingHorizontal: 4 },
    note: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_SOFT, paddingHorizontal: 4 },
    pressed: { backgroundColor: PaperInk.PAPER },
    title: { fontWeight: '800' },
});
