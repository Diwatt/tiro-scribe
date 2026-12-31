import type React from 'react';
import type { ReactNode } from 'react';
import { StageKind } from '@/ViewModel/PatientSearch/Synthesis/Value/StageKind';
import type { StageView } from '@/ViewModel/PatientSearch/Synthesis/Value/StageView';
import type { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';
import type { ResultsView } from '@/ViewModel/PatientSearch/Value/ResultsView';
import type { ResultTab } from '@/ViewModel/PatientSearch/Value/ResultTab';
import { PatientSearchResults } from './PatientSearchResults';

interface Props {
    view: ResultsView;
    stage: StageView | null;
    synthesis: ReactNode;
    selectedTab: ResultTab;
    isPassagesExpanded: boolean;
    onSelectTab?: (tab: ResultTab) => void;
    onToggleExpanded?: () => void;
    onOpenPassage?: (passage: PassageView) => void;
    onSeePassages?: (encounterId: string) => void;
}

/** The results, with the synthesis above them once it is under way rather than only offered. */
export function PatientSearchResultsSection(props: Props): React.JSX.Element {
    const isStageOnTop = props.stage !== null && props.stage.kind !== StageKind.Launch;

    return (
        <>
            {isStageOnTop ? props.synthesis : null}
            <PatientSearchResults
                view={props.view}
                selectedTab={props.selectedTab}
                isPassagesExpanded={props.isPassagesExpanded}
                synthesis={isStageOnTop ? null : props.synthesis}
                onSelectTab={props.onSelectTab}
                onToggleExpanded={props.onToggleExpanded}
                onOpenPassage={props.onOpenPassage}
                onSeePassages={props.onSeePassages}
            />
        </>
    );
}
