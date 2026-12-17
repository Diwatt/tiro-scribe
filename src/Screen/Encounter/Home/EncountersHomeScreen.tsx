import { Lock } from 'lucide-react-native';
import type React from 'react';
import { LargeTitle, ScreenFrame, Tag } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { EncounterPreview } from '@/Screen/Display';
import { Tone } from '@/theme/Tone';
import { DownloadPanel } from './DownloadPanel';
import { QueuePanel } from '../Queue/QueuePanel';
import { RecentEncounterPanel } from './RecentEncounterPanel';
import { RecordHero } from './RecordHero';
import { SetupPanel } from './SetupPanel';

interface Props {
    dateLabel: string;
    recent: readonly EncounterPreview[];
    runningPercent?: number;
    runningDetail?: string;
    nbWaitingEncounters?: number;
    freeSpace?: string;
    isSetupNeeded?: boolean;
    downloadLabel?: string;
    downloadProgress?: number;
    isRecordDisabled?: boolean;
    onRecord?: () => void;
    onSetup?: () => void;
    onOpenQueue?: () => void;
    onOpenEncounter?: (id: string) => void;
}

/** Encounters tab: start an encounter, see what waits for transcription, reopen recent encounters. */
export function EncountersHomeScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const nbWaiting = props.nbWaitingEncounters ?? 0;
    const hasQueue = props.runningPercent !== undefined || nbWaiting > 0;

    return (
        <ScreenFrame hasTabBar>
            <LargeTitle
                overline={props.dateLabel}
                title={LL.homeScreen.title()}
                trailing={<Tag label={LL.homeScreen.onDevice()} tone={Tone.Privacy} icon={Lock} />}
            />
            <SetupPanel isSetupNeeded={props.isSetupNeeded} onSetup={props.onSetup} />
            <DownloadPanel label={props.downloadLabel} progress={props.downloadProgress} />
            <RecordHero isDisabled={props.isRecordDisabled} freeSpace={props.freeSpace} onRecord={props.onRecord} />
            <QueuePanel
                nbWaiting={nbWaiting}
                runningPercent={props.runningPercent}
                runningDetail={props.runningDetail}
                onOpenQueue={props.onOpenQueue}
            />
            <RecentEncounterPanel
                recent={props.recent}
                hasQueue={hasQueue}
                onOpenEncounter={props.onOpenEncounter}
            />
        </ScreenFrame>
    );
}
