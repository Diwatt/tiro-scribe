import { Lock } from 'lucide-react-native';
import type React from 'react';
import { LargeTitle, ScreenFrame, Tag } from '@/Components';
import { useLocalization } from '@/Localization';
import { Tone } from '@/theme/Tone';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import type { DownloadPanelView } from '@/ViewModel/Home/Value/DownloadPanelView';
import type { HomePatientCard } from '@/ViewModel/Home/Value/HomePatientCard';
import type { QueuePanelView } from '@/ViewModel/Home/Value/QueuePanelView';
import type { RecordHeroView } from '@/ViewModel/Home/Value/RecordHeroView';
import { QueuePanel } from '../Queue/QueuePanel';
import { DownloadPanel } from './DownloadPanel';
import { PatientCardPanel } from './PatientCardPanel';
import { RecentEncounterPanel } from './RecentEncounterPanel';
import { RecordHero } from './RecordHero';

interface Props {
    dateLabel: string;
    recent: readonly EncounterPreviewView[];
    patientCard: HomePatientCard | null;
    queue: QueuePanelView;
    installPanel: DownloadPanelView | null;
    recordHero: RecordHeroView;
    onRecord: () => void;
    onInstall?: () => void;
    onRetry?: () => void;
    onOpenRunning: () => void;
    onOpenQueue: () => void;
    onOpenEncounter: (id: string) => void;
    onOpenIdentify: (encounterId: string) => void;
    onOpenModels?: () => void;
    onSeeAllEncounters?: () => void;
}

/** Encounters tab: start an encounter, see what waits for transcription, reopen recent encounters. */
export function HomeLayout(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const nbWaiting = props.queue.nbWaiting;
    const hasQueue = props.queue.runningPercent !== null || nbWaiting > 0;

    return (
        <ScreenFrame hasTabBar>
            <LargeTitle
                overline={props.dateLabel}
                title={LL.homeScreen.title()}
                trailing={<Tag label={LL.homeScreen.onDevice()} tone={Tone.Privacy} icon={Lock} />}
            />
            <DownloadPanel
                view={props.installPanel}
                onOpenModels={props.onOpenModels}
                onInstall={props.onInstall}
                onRetry={props.onRetry}
            />
            <RecordHero view={props.recordHero} onRecord={props.onRecord} />
            <QueuePanel
                nbWaiting={nbWaiting}
                isCharging={props.queue.isCharging}
                runningPercent={props.queue.runningPercent}
                runningTitle={props.queue.runningTitle}
                runningDetail={props.queue.runningDetail}
                onOpenRunning={props.onOpenRunning}
                onOpenQueue={props.onOpenQueue}
            />
            {props.patientCard === null ? null : (
                <PatientCardPanel card={props.patientCard} onIdentify={props.onOpenIdentify} />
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
