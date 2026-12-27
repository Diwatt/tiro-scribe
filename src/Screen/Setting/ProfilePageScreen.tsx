import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GroupedList, LargeTitle, ListRow, NavigationBar, ScreenFrame, SectionLabel, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    language: string;
    email: string;
    onBack?: () => void;
    onEditLanguage?: () => void;
}

/** Therapist profile: working language and account email only (V1). */
export function ProfilePageScreen({ language, email, onBack, onEditLanguage }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar
                backLabel={LL.settingsHome.title()}
                onBack={onBack}
                trailing={
                    onEditLanguage === undefined ? null : (
                        <Pressable onPress={onEditLanguage} accessibilityRole="button" hitSlop={8} style={STYLES.edit}>
                            <Text style={STYLES.editLabel}>{LL.encounter.edit()}</Text>
                        </Pressable>
                    )
                }
            />
            <LargeTitle title={LL.profilePage.title()} />
            <View style={STYLES.section}>
                <SectionLabel label={LL.profilePage.transcription()} />
                <GroupedList>
                    <ListRow title={LL.profilePage.languages()} value={language} />
                </GroupedList>
            </View>
            <View style={STYLES.section}>
                <SectionLabel label={LL.profilePage.account()} />
                <GroupedList>
                    <ListRow title={LL.profilePage.email()} value={email} />
                </GroupedList>
                <Text style={STYLES.footnote}>{LL.profilePage.footnote()}</Text>
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    edit: { minHeight: Metric.TOUCH, justifyContent: 'center', paddingHorizontal: 4 },
    editLabel: { fontSize: 17, fontWeight: '600', color: PaperInk.INK },
    footnote: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED, paddingHorizontal: 16 },
    section: { gap: 8 },
});
