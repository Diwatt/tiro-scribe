import { Trash2 } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { LargeTitle, NavigationBar, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { QueueBannerView } from '@/ViewModel/Queue/Value/QueueBannerView';
import type { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';
import { QueueStatusBanner } from './QueueStatusBanner';
import { QueueWaitingEncounters } from './QueueWaitingEncounters';

interface Props {
    /** Null when nothing waits. */
    status: QueueBannerView | null;
    waiting: readonly QueuedEncounterView[];
    onBack?: () => void;
    onResume?: (id: string) => void;
    onOpenEncounter?: (id: string) => void;
}

/** The encounters waiting for their transcription, and why they wait; the running one has its own screen. */
export function QueueScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.homeScreen.title()} onBack={props.onBack} />
            <LargeTitle title={LL.queue.title()} />
            {props.status === null ? null : <QueueStatusBanner status={props.status} />}
            {props.waiting.length === 0 ? (
                <Text style={[STYLES.muted, STYLES.empty]}>{LL.queue.empty()}</Text>
            ) : (
                <QueueWaitingEncounters
                    encounters={props.waiting}
                    onResume={props.onResume}
                    onOpen={props.onOpenEncounter}
                />
            )}
            <View style={STYLES.footnote}>
                <Trash2 size={16} color={PaperInk.TEXT_MUTED} strokeWidth={2} />
                <Text style={[STYLES.muted, STYLES.flex]}>{LL.queue.destroyed()}</Text>
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    empty: { paddingHorizontal: 8 },
    flex: { flex: 1, gap: 2 },
    footnote: { flexDirection: 'row', gap: 8, paddingHorizontal: 8 },
    muted: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
});
