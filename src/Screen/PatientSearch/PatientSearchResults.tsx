import type React from 'react';
import type { ReactNode } from 'react';
import { SegmentedControl } from '@/Components';
import { useLocalization } from '@/Localization';
import type { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';
import { ResultsView } from '@/ViewModel/PatientSearch/Value/ResultsView';
import { ResultTab } from '@/ViewModel/PatientSearch/Value/ResultTab';
import { PatientEvolutionList } from './PatientEvolutionList';
import { PatientPassageList } from './PatientPassageList';

interface Props {
    view: ResultsView;
    selectedTab: ResultTab;
    isPassagesExpanded: boolean;
    synthesis?: ReactNode;
    onSelectTab?: (tab: ResultTab) => void;
    onToggleExpanded?: () => void;
    onOpenPassage?: (passage: PassageView) => void;
    onSeePassages?: (encounterId: string) => void;
}

/** The two readings of one search; a single encounter has passages only. */
export function PatientSearchResults(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const evolution = props.view.evolution;
    const isEvolutionShown = evolution !== null && props.selectedTab === ResultTab.Evolution;

    return (
        <>
            {evolution === null ? null : (
                <SegmentedControl
                    label={LL.subjectSearch.tabs()}
                    options={[LL.subjectSearch.tabPassages(), LL.subjectSearch.tabEvolution()]}
                    selectedIndex={ResultsView.TABS.indexOf(props.selectedTab)}
                    onChange={(index) => props.onSelectTab?.(ResultsView.TABS[index] as ResultTab)}
                />
            )}
            {isEvolutionShown ? (
                <PatientEvolutionList
                    view={evolution}
                    onOpenPassage={props.onOpenPassage}
                    onSeePassages={props.onSeePassages}
                />
            ) : (
                <PatientPassageList
                    view={props.view.passages}
                    isExpanded={props.isPassagesExpanded}
                    synthesis={props.synthesis}
                    onToggleExpanded={props.onToggleExpanded}
                    onOpenPassage={props.onOpenPassage}
                />
            )}
        </>
    );
}
