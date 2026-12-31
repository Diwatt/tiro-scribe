import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { NavigationBar, ScreenFrame, SearchField, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { TypeScale } from '@/theme/TypeScale';
import { NoticeKind } from '@/ViewModel/PatientSearch/Value/NoticeKind';
import type { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';
import type { PatientSearchScreenView } from '@/ViewModel/PatientSearch/Value/PatientSearchScreenView';
import { PatientSearchViewKind } from '@/ViewModel/PatientSearch/Value/PatientSearchViewKind';
import type { ResultTab } from '@/ViewModel/PatientSearch/Value/ResultTab';
import type { SourceView } from '@/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import { StageKind } from '@/ViewModel/PatientSearch/Synthesis/Value/StageKind';
import type { StageView } from '@/ViewModel/PatientSearch/Synthesis/Value/StageView';
import { PatientNoticePanel } from './PatientNoticePanel';
import { PatientPreparationNotice } from './PatientPreparationNotice';
import { PatientSearchResults } from './PatientSearchResults';
import { PatientSearchStart } from './PatientSearchStart';
import { StageSection } from './Synthesis/StageSection';

interface Props {
    view: PatientSearchScreenView;
    query: string;
    selectedTab: ResultTab;
    isPassagesExpanded: boolean;
    isSearching: boolean;
    synthesis?: StageView | null;
    onChangeQuery?: (text: string) => void;
    onClear?: () => void;
    onSearch?: (query: string) => void;
    onSelectTab?: (tab: ResultTab) => void;
    onToggleExpanded?: () => void;
    onOpenPassage?: (passage: PassageView) => void;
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
    const stage = props.synthesis ?? null;
    const isEmptyResult = content.kind === PatientSearchViewKind.Notice && content.noticeKind === NoticeKind.Empty;
    const isOfferedInNotice = isEmptyResult && stage?.kind === StageKind.Launch;
    const isStageOnTop = stage !== null && stage.kind !== StageKind.Launch;
    const synthesis =
        stage === null ? null : (
            <StageSection
                view={stage}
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
            {content.kind === PatientSearchViewKind.Start ? (
                <View style={STYLES.heading}>
                    <Text style={TypeScale.TITLE} accessibilityRole="header">
                        {content.title}
                    </Text>
                    <Text style={TypeScale.CAPTION}>{content.subtitle}</Text>
                </View>
            ) : null}
            <SearchField
                placeholder={props.view.placeholder}
                value={props.query}
                clearLabel={LL.subjectSearch.clear()}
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
            {content.kind === PatientSearchViewKind.Results && isStageOnTop ? synthesis : null}
            {content.kind === PatientSearchViewKind.Results ? (
                <PatientSearchResults
                    view={content}
                    selectedTab={props.selectedTab}
                    isPassagesExpanded={props.isPassagesExpanded}
                    synthesis={isStageOnTop ? null : synthesis}
                    onSelectTab={props.onSelectTab}
                    onToggleExpanded={props.onToggleExpanded}
                    onOpenPassage={props.onOpenPassage}
                    onSeePassages={props.onSeePassages}
                />
            ) : null}
            {content.kind === PatientSearchViewKind.Notice ? (
                <PatientNoticePanel
                    view={content}
                    onAction={
                        content.noticeKind === NoticeKind.ModelUnavailable ? props.onOpenModels : props.onRetry
                    }
                    onStartFromSummaries={isOfferedInNotice ? props.onLaunchSynthesis : undefined}
                />
            ) : null}
            {isEmptyResult && isStageOnTop ? synthesis : null}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    heading: { gap: 2, paddingHorizontal: 4 },
});
