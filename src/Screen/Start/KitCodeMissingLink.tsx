import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    onPress?: () => void;
}

/** Secondary link opening the missing-kit screen from the code entry. */
export function KitCodeMissingLink({ onPress }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Pressable onPress={onPress} accessibilityRole="button" style={STYLES.link}>
            <Text style={STYLES.linkText}>{LL.kitRecovery.missingLink()}</Text>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    link: { minHeight: 44, justifyContent: 'center' },
    linkText: { textAlign: 'center', fontSize: 16, fontWeight: '500', color: PaperInk.ACCENT },
});
