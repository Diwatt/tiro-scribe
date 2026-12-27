import { Lock } from 'lucide-react-native';
import type React from 'react';
import { LargeTitle, ScreenFrame, Tag } from '@/Components';
import { useLocalization } from '@/Localization';
import type { EncounterPreview } from '@/ViewData';
import type { HomeSubjectPrompt } from '@/State/Home/Value/HomeSubjectPrompt';
import { Tone } from '@/theme/Tone';
import { QueuePanel } from '../Queue/QueuePanel';
import { DownloadPanel } from './DownloadPanel';
import { RecentEncounterPanel } from './RecentEncounterPanel';
import { RecordHero } from './RecordHero';
import { SetupPanel } from './SetupPanel';
import { SubjectPromptPanel } from './SubjectPromptPanel';

interface Props {
    dateLabel: string;
    recent: readonly EncounterPreview[];
    subjectPrompt: HomeSubjectPrompt | null;
    runningPercent: number | null;
    runningTitle: string | null;
    runningDetail: string | null;
    nbWaitingEncounters: number;
    isCharging: boolean;
    freeSpace: string | null;
    isSetupNeeded: boolean;
    downloadLabel: string | null;
    downloadProgress: number;
    isRecordDisabled: boolean;
    onRecord: () => void;
    onSetup: () => void;
    onOpenQueue: () => void;
    onOpenEncounter: (id: string) => void;
    onOpenIdentify: (encounterId: string) => void;
    onOpenModels?: () => void;
    onSeeAllEncounters?: () => void;
}

/** Encounters tab: start an encounter, see what waits for transcription, reopen recent encounters. */
export function EncountersHomeScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const nbWaiting = props.nbWaitingEncounters;
    const hasQueue = props.runningPercent !== null || nbWaiting > 0;

    return (
        <ScreenFrame hasTabBar>
            <LargeTitle
                overline={props.dateLabel}
                title={LL.homeScreen.title()}
                trailing={<Tag label={LL.homeScreen.onDevice()} tone={Tone.Privacy} icon={Lock} />}
            />
            <SetupPanel isSetupNeeded={props.isSetupNeeded} onSetup={props.onSetup} />
            <DownloadPanel
                label={props.downloadLabel}
                progress={props.downloadProgress}
                onPress={props.onOpenModels}
            />
            <RecordHero isDisabled={props.isRecordDisabled} freeSpace={props.freeSpace} onRecord={props.onRecord} />
            <QueuePanel
                nbWaiting={nbWaiting}
                isCharging={props.isCharging}
                runningPercent={props.runningPercent}
                runningTitle={props.runningTitle}
                runningDetail={props.runningDetail}
                onOpenQueue={props.onOpenQueue}
            />
            {props.subjectPrompt === null ? null : (
                <SubjectPromptPanel prompt={props.subjectPrompt} onIdentify={props.onOpenIdentify} />
            )}
            <RecentEncounterPanel
                recent={props.recent}
                hasQueue={hasQueue}
                onOpenEncounter={props.onOpenEncounter}
                onSeeAll={props.onSeeAllEncounters}
            />
        </ScreenFrame>
    );
}
