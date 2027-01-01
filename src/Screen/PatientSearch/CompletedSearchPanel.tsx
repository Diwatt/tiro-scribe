import type React from 'react';
import type { ReactNode } from 'react';
import { SegmentedControl } from '@/Components';
import { useLocalization } from '@/Localization';
import type { SearchResultView } from '@/ViewModel/PatientSearch/Value/SearchResultView';
import { CompletedSearchView } from '@/ViewModel/PatientSearch/Value/CompletedSearchView';
import { ResultTab } from '@/ViewModel/PatientSearch/Value/ResultTab';
import { PatientEvolutionList } from './PatientEvolutionList';
import { SearchResultList } from './SearchResultList';

interface Props {
    view: CompletedSearchView;
    selectedTab: ResultTab;
    isPassagesExpanded: boolean;
    synthesis?: ReactNode;
    onSelectTab?: (tab: ResultTab) => void;
    onToggleExpanded?: () => void;
    onOpenPassage?: (passage: SearchResultView) => void;
    onSeePassages?: (encounterId: string) => void;
}

/** The two readings of one search; a single encounter has passages only. */
export function CompletedSearchPanel(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const evolution = props.view.evolution;
    const isEvolutionShown = evolution !== null && props.selectedTab === ResultTab.Evolution;

    return (
        <>
            {evolution === null ? null : (
                <SegmentedControl
                    label={LL.patientSearch.tabs()}
                    options={[LL.patientSearch.tabPassages(), LL.patientSearch.tabEvolution()]}
                    selectedIndex={CompletedSearchView.TABS.indexOf(props.selectedTab)}
                    onChange={(index) => props.onSelectTab?.(CompletedSearchView.TABS[index] as ResultTab)}
                />
            )}
            {isEvolutionShown ? (
                <PatientEvolutionList
                    view={evolution}
                    onOpenPassage={props.onOpenPassage}
                    onSeePassages={props.onSeePassages}
                />
            ) : (
                <SearchResultList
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
