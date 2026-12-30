import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { ButtonKind, Panel, PillButton, ProgressBar, Text } from '@/Components';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import type { DownloadPanelView } from '@/ViewModel/Home/Value/DownloadPanelView';
import { DownloadPanelAction } from '@/ViewModel/Home/Value/DownloadPanelAction';

interface Props {
    reading: DownloadPanelView | null;
    onOpenModels?: () => void;
    onInstall?: () => void;
    onRetry?: () => void;
}

/** The model installation panel above the record hero; tapping it opens the models page. */
export function DownloadPanel({ reading, onOpenModels, onInstall, onRetry }: Props): React.JSX.Element | null {
    if (reading === null) {
        return null;
    }

    const handleAction = (): void => {
        if (reading.action === DownloadPanelAction.Install) {
            onInstall?.();

            return;
        }
        if (reading.action === DownloadPanelAction.Retry) {
            onRetry?.();
        }
    };

    return (
        <Pressable
            onPress={onOpenModels}
            disabled={onOpenModels === undefined}
            accessibilityRole="button"
            accessibilityLabel={reading.title}
            style={({ pressed }) => pressed && STYLES.pressed}
        >
            <Panel>
                <Text style={STYLES.strong}>{reading.title}</Text>
                {reading.detail === '' ? null : <Text style={STYLES.detail}>{reading.detail}</Text>}
                {reading.progress === null ? null : <ProgressBar progress={reading.progress} label={reading.title} />}
                {reading.actionLabel === null ? null : (
                    <PillButton
                        label={reading.actionLabel}
                        kind={reading.action === DownloadPanelAction.Install ? ButtonKind.Primary : ButtonKind.Outline}
                        height={Metric.PILL_IN_CARD_HEIGHT}
                        onPress={handleAction}
                    />
                )}
            </Panel>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    pressed: { opacity: 0.7 },
    strong: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
