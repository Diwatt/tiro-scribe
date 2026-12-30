import { Trash2 } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { LargeTitle, NavigationBar, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { QueueStatus } from '@/ViewModel/Queue/Value/QueueStatus';
import type { QueuedEncounter } from '@/ViewModel/Queue/Value/QueuedEncounter';
import type { RunningEncounter } from '@/ViewModel/Queue/Value/RunningEncounter';
import { QueueRunningEncounter } from './QueueRunningEncounter';
import { QueueStatusBanner } from './QueueStatusBanner';
import { QueueWaitingEncounters } from './QueueWaitingEncounters';

interface Props {
    /** Null on an empty queue. */
    status: QueueStatus | null;
    remainingMinutes?: number;
    nbQueuedEncounters: number;
    overallProgress: number;
    current?: RunningEncounter;
    next: readonly QueuedEncounter[];
    onBack?: () => void;
    onResume?: (id: string) => void;
    onOpenCurrent?: () => void;
    onReadCurrent?: () => void;
    onOpenEncounter?: (id: string) => void;
}

/** Transcription queue: status banner, current encounter stages, encounters waiting. */
export function QueueScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.homeScreen.title()} onBack={props.onBack} />
            <LargeTitle title={LL.queue.title()} />
            {props.status !== null ? (
                <QueueStatusBanner
                    status={props.status}
                    remainingMinutes={props.remainingMinutes}
                    nbQueuedEncounters={props.nbQueuedEncounters}
                    overallProgress={props.overallProgress}
                />
            ) : null}
            {props.current ? (
                <QueueRunningEncounter
                    encounter={props.current}
                    onPress={props.onOpenCurrent}
                    onReadTranscript={props.onReadCurrent}
                />
            ) : null}
            {props.next.length > 0 ? (
                <QueueWaitingEncounters
                    encounters={props.next}
                    onResume={props.onResume}
                    onOpen={props.onOpenEncounter}
                />
            ) : null}
            <View style={STYLES.footnote}>
                <Trash2 size={16} color={PaperInk.TEXT_MUTED} strokeWidth={2} />
                <Text style={[STYLES.muted, STYLES.flex]}>{LL.queue.destroyed()}</Text>
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    flex: { flex: 1, gap: 2 },
    footnote: { flexDirection: 'row', gap: 8, paddingHorizontal: 8 },
    muted: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
});
