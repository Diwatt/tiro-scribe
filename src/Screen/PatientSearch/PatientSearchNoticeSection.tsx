import type React from 'react';
import type { ReactNode } from 'react';
import { StageKind } from '@/ViewModel/PatientSearch/Synthesis/Value/StageKind';
import type { StageView } from '@/ViewModel/PatientSearch/Synthesis/Value/StageView';
import { NoticeKind } from '@/ViewModel/PatientSearch/Value/NoticeKind';
import type { NoticeView } from '@/ViewModel/PatientSearch/Value/NoticeView';
import { PatientNoticePanel } from './PatientNoticePanel';

interface Props {
    view: NoticeView;
    stage: StageView | null;
    synthesis: ReactNode;
    onRetry?: () => void;
    onOpenModels?: () => void;
    onLaunchSynthesis?: () => void;
}

/** A notice with its action, and the synthesis offered from an empty result or shown under it. */
export function PatientSearchNoticeSection(props: Props): React.JSX.Element {
    const isEmptyResult = props.view.noticeKind === NoticeKind.Empty;
    const isStageOnTop = props.stage !== null && props.stage.kind !== StageKind.Launch;
    const isSynthesisOffered = isEmptyResult && props.stage?.kind === StageKind.Launch;
    const isSynthesisShown = isEmptyResult && isStageOnTop;
    const onAction = props.view.noticeKind === NoticeKind.ModelUnavailable ? props.onOpenModels : props.onRetry;

    return (
        <>
            <PatientNoticePanel
                view={props.view}
                onAction={onAction}
                onStartFromSummaries={isSynthesisOffered ? props.onLaunchSynthesis : undefined}
            />
            {isSynthesisShown ? props.synthesis : null}
        </>
    );
}
