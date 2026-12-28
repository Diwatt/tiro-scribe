import { Lock } from 'lucide-react-native';
import type React from 'react';
import { LargeTitle, ScreenFrame, Tag } from '@/Components';
import { useLocalization } from '@/Localization';
import type { HomeSubjectPrompt } from '@/State/Home/Value/HomeSubjectPrompt';
import { Tone } from '@/theme/Tone';
import type { DownloadPanelReading, EncounterPreview, RecordHeroReading } from '@/ViewData';
import { QueuePanel } from '../Queue/QueuePanel';
import { DownloadPanel } from './DownloadPanel';
import { RecentEncounterPanel } from './RecentEncounterPanel';
import { RecordHero } from './RecordHero';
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
    installPanel: DownloadPanelReading | null;
    recordHero: RecordHeroReading;
    onRecord: () => void;
    onInstall?: () => void;
    onRetry?: () => void;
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
            <DownloadPanel
                reading={props.installPanel}
                onOpenModels={props.onOpenModels}
                onInstall={props.onInstall}
                onRetry={props.onRetry}
            />
            <RecordHero reading={props.recordHero} onRecord={props.onRecord} />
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
