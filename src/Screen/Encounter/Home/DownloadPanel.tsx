import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Panel, PillButton, ProgressBar, Text } from '@/Components';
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
                <View style={STYLES.head}>
                    <View style={STYLES.texts}>
                        <Text style={STYLES.strong}>{view.title}</Text>
                        {view.detail === '' ? null : <Text style={STYLES.detail}>{view.detail}</Text>}
                    </View>
                    {onOpenModels === undefined ? null : (
                        <ChevronRight size={16} color={PaperInk.CHEVRON_SOFT} strokeWidth={2.4} />
                    )}
                </View>
                {view.progress === null ? null : (
                    <ProgressBar progress={view.progress} height={4} label={view.title} />
                )}
                {view.actionLabel === null ? null : (
                    <PillButton
                        label={view.actionLabel}
                        height={50}
                        onPress={handleAction}
                    />
                )}
            </Panel>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pressed: { opacity: 0.7 },
    strong: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    texts: { flex: 1, gap: 2 },
});
