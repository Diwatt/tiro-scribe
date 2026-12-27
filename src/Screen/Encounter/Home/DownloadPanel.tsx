import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Panel, ProgressBar, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    label: string | null;
    progress: number;
    onPress?: () => void;
}

/** The model download progress, above the record hero; tapping it opens the models page. */
export function DownloadPanel({ label, progress, onPress }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();

    if (label === null) {
        return null;
    }

    return (
        <Pressable
            onPress={onPress}
            disabled={onPress === undefined}
            accessibilityRole="button"
            accessibilityLabel={LL.models.title()}
            style={({ pressed }) => pressed && STYLES.pressed}
        >
            <Panel>
                <Text style={STYLES.strong}>{label}</Text>
                <ProgressBar progress={progress} label={label} />
            </Panel>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    pressed: { opacity: 0.7 },
    strong: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
