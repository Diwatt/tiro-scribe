import { Trash2 } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { LargeTitle, NavigationBar, ScreenFrame, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { QueuedEncounter, RunningEncounter } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { QueueChargingBanner } from './QueueChargingBanner';
import { QueueRunningEncounter } from './QueueRunningEncounter';
import { QueueWaitingEncounters } from './QueueWaitingEncounters';

interface Props {
    isCharging: boolean;
    remainingMinutes?: number;
    isWaitingForRetry?: boolean;
    nbQueuedEncounters: number;
    overallProgress: number;
    current?: RunningEncounter;
    next: readonly QueuedEncounter[];
    onBack?: () => void;
    onResume?: (id: string) => void;
    onOpenCurrent?: () => void;
    onOpenEncounter?: (id: string) => void;
}

/** Transcription queue: charging banner, current encounter stages, encounters waiting. */
export function QueueScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.homeScreen.title()} onBack={props.onBack} />
            <LargeTitle title={LL.queue.title()} />
            {props.isCharging ? (
                <QueueChargingBanner
                    remainingMinutes={props.remainingMinutes}
                    nbQueuedEncounters={props.nbQueuedEncounters}
                    overallProgress={props.overallProgress}
                />
            ) : null}
            {props.current ? (
                <QueueRunningEncounter
                    encounter={props.current}
                    isWaitingForRetry={props.isWaitingForRetry}
                    onPress={props.onOpenCurrent}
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
