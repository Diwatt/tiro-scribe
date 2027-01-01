import type React from 'react';
import type { ReactNode } from 'react';
import type { SynthesisView } from '@/ViewModel/PatientSearch/Synthesis/Value/SynthesisView';
import type { SearchResultView } from '@/ViewModel/PatientSearch/Value/SearchResultView';
import type { CompletedSearchView } from '@/ViewModel/PatientSearch/Value/CompletedSearchView';
import type { ResultTab } from '@/ViewModel/PatientSearch/Value/ResultTab';
import { SynthesisPhase } from '@/ViewModel/PatientSearch/Value/SynthesisPhase';
import { CompletedSearchPanel } from './CompletedSearchPanel';

interface Props {
    view: CompletedSearchView;
    synthesisView: SynthesisView | null;
    synthesis: ReactNode;
    selectedTab: ResultTab;
    isPassagesExpanded: boolean;
    onSelectTab?: (tab: ResultTab) => void;
    onToggleExpanded?: () => void;
    onOpenPassage?: (passage: SearchResultView) => void;
    onSeePassages?: (encounterId: string) => void;
}

/** The results, with the synthesis above them once it is under way rather than only offered. */
export function CompletedSearchSection(props: Props): React.JSX.Element {
    const isSynthesisViewOnTop =
        props.synthesisView !== null && props.synthesisView.kind !== SynthesisPhase.Launch;

    return (
        <>
            {isSynthesisViewOnTop ? props.synthesis : null}
            <CompletedSearchPanel
                view={props.view}
                selectedTab={props.selectedTab}
                isPassagesExpanded={props.isPassagesExpanded}
                synthesis={isSynthesisViewOnTop ? null : props.synthesis}
                onSelectTab={props.onSelectTab}
                onToggleExpanded={props.onToggleExpanded}
                onOpenPassage={props.onOpenPassage}
                onSeePassages={props.onSeePassages}
            />
        </>
    );
}
