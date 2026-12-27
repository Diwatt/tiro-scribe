import { CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, ScreenFrame, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    message: string;
    onRetry: () => void;
    onBack: () => void;
}

/** Full-screen failure for a route whose data could not be read: a plain sentence, retry and back. */
export function LoadFailureScreen({ message, onRetry, onBack }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame
            isScrollable={false}
            footer={
                <>
                    <PillButton label={LL.shell.retry()} onPress={onRetry} />
                    <PillButton label={LL.shell.back()} kind={ButtonKind.Outline} onPress={onBack} />
                </>
            }
        >
            <View style={STYLES.center}>
                <View style={STYLES.tile}>
                    <CircleAlert size={30} color={PaperInk.DANGER_INK} strokeWidth={2} />
                </View>
                <Text style={[TypeScale.TITLE, STYLES.centered]} accessibilityRole="header">
                    {message}
                </Text>
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 16 },
    centered: { textAlign: 'center' },
    tile: {
        width: 64,
        height: 64,
        borderRadius: 20,
        backgroundColor: PaperInk.DANGER_SOFT,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
