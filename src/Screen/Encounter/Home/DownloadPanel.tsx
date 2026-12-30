import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { ButtonKind, Panel, PillButton, ProgressBar, Text } from '@/Components';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import type { DownloadPanelView } from '@/ViewModel/Home/Value/DownloadPanelView';
import { DownloadPanelAction } from '@/ViewModel/Home/Value/DownloadPanelAction';

interface Props {
    view: DownloadPanelView | null;
    onOpenModels?: () => void;
    onInstall?: () => void;
    onRetry?: () => void;
}

/** The model installation panel above the record hero; tapping it opens the models page. */
export function DownloadPanel({ view, onOpenModels, onInstall, onRetry }: Props): React.JSX.Element | null {
    if (view === null) {
        return null;
    }

    const handleAction = (): void => {
        if (view.action === DownloadPanelAction.Install) {
            onInstall?.();

            return;
        }
        if (view.action === DownloadPanelAction.Retry) {
            onRetry?.();
        }
    };

    return (
        <Pressable
            onPress={onOpenModels}
            disabled={onOpenModels === undefined}
            accessibilityRole="button"
            accessibilityLabel={view.title}
            style={({ pressed }) => pressed && STYLES.pressed}
        >
            <Panel>
                <Text style={STYLES.strong}>{view.title}</Text>
                {view.detail === '' ? null : <Text style={STYLES.detail}>{view.detail}</Text>}
                {view.progress === null ? null : <ProgressBar progress={view.progress} label={view.title} />}
                {view.actionLabel === null ? null : (
                    <PillButton
                        label={view.actionLabel}
                        kind={view.action === DownloadPanelAction.Install ? ButtonKind.Primary : ButtonKind.Outline}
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
