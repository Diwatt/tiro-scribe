import type React from 'react';
import { NavigationBar, ScreenFrame, SearchField } from '@/Components';
import { useLocalization } from '@/Localization';
import type { SourceView } from '@/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import type { SynthesisView } from '@/ViewModel/PatientSearch/Synthesis/Value/SynthesisView';
import type { SearchResultView } from '@/ViewModel/PatientSearch/Value/SearchResultView';
import type { PatientSearchScreenView } from '@/ViewModel/PatientSearch/Value/PatientSearchScreenView';
import { PatientSearchViewKind } from '@/ViewModel/PatientSearch/Value/PatientSearchViewKind';
import type { ResultTab } from '@/ViewModel/PatientSearch/Value/ResultTab';
import { PatientPreparationNotice } from './PatientPreparationNotice';
import { PatientSearchHeading } from './PatientSearchHeading';
import { PatientSearchNoticeSection } from './PatientSearchNoticeSection';
import { CompletedSearchSection } from './CompletedSearchSection';
import { PatientSearchStart } from './PatientSearchStart';
import { SynthesisSection } from './SynthesisSection';

interface Props {
    view: PatientSearchScreenView;
    query: string;
    selectedTab: ResultTab;
    isPassagesExpanded: boolean;
    isSearching: boolean;
    synthesis?: SynthesisView | null;
    onChangeQuery?: (text: string) => void;
    onClear?: () => void;
    onSearch?: (query: string) => void;
    onSelectTab?: (tab: ResultTab) => void;
    onToggleExpanded?: () => void;
    onOpenPassage?: (passage: SearchResultView) => void;
    onSeePassages?: (encounterId: string) => void;
    onOpenModels?: () => void;
    onLaunchSynthesis?: () => void;
    onCancelSynthesis?: () => void;
    onUseSummaries?: () => void;
    onOpenSource?: (source: SourceView) => void;
    onRetry?: () => void;
    onBack?: () => void;
}

/** Search in one subject's encounters: the field stays on top, the start,
 * the results or a notice follow under it. */
export function PatientSearchScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const { content, preparation } = props.view;
    const synthesisView = props.synthesis ?? null;
    const synthesis =
        synthesisView === null ? null : (
            <SynthesisSection
                view={synthesisView}
                onLaunch={props.onLaunchSynthesis}
                onCancel={props.onCancelSynthesis}
                onUseSummaries={props.onUseSummaries}
                onOpenSource={props.onOpenSource}
                onOpenModels={props.onOpenModels}
            />
        );

    return (
        <ScreenFrame>
            <NavigationBar backLabel={props.view.backLabel} onBack={props.onBack} />
            {content.kind === PatientSearchViewKind.Start ? <PatientSearchHeading view={content} /> : null}
            <SearchField
                placeholder={props.view.placeholder}
                value={props.query}
                clearLabel={LL.patientSearch.clear()}
                isLarge
                isBusy={props.isSearching}
                isDisabled={!props.view.isFieldEnabled()}
                onChangeText={props.onChangeQuery}
                onClear={props.onClear}
                onSubmitEditing={() => props.onSearch?.(props.query)}
            />
            {preparation === null ? null : <PatientPreparationNotice view={preparation} />}
            {content.kind === PatientSearchViewKind.Start ? (
                <PatientSearchStart view={content} synthesis={synthesis} onPickSuggestion={props.onSearch} />
            ) : null}
            {content.kind === PatientSearchViewKind.Results ? (
                <CompletedSearchSection
                    view={content}
                    synthesisView={synthesisView}
                    synthesis={synthesis}
                    selectedTab={props.selectedTab}
                    isPassagesExpanded={props.isPassagesExpanded}
                    onSelectTab={props.onSelectTab}
                    onToggleExpanded={props.onToggleExpanded}
                    onOpenPassage={props.onOpenPassage}
                    onSeePassages={props.onSeePassages}
                />
            ) : null}
            {content.kind === PatientSearchViewKind.Notice ? (
                <PatientSearchNoticeSection
                    view={content}
                    synthesisView={synthesisView}
                    synthesis={synthesis}
                    onRetry={props.onRetry}
                    onOpenModels={props.onOpenModels}
                    onLaunchSynthesis={props.onLaunchSynthesis}
                />
            ) : null}
        </ScreenFrame>
    );
}
