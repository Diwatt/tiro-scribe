import type React from 'react';
import type { ReactNode } from 'react';
import type { SynthesisView } from '@/ViewModel/PatientSearch/Synthesis/Value/SynthesisView';
import { NoticeKind } from '@/ViewModel/PatientSearch/Value/NoticeKind';
import type { NoticeView } from '@/ViewModel/PatientSearch/Value/NoticeView';
import { SynthesisPhase } from '@/ViewModel/PatientSearch/Value/SynthesisPhase';
import { PatientNoticePanel } from './PatientNoticePanel';

interface Props {
    view: NoticeView;
    synthesisView: SynthesisView | null;
    synthesis: ReactNode;
    onRetry?: () => void;
    onOpenModels?: () => void;
    onLaunchSynthesis?: () => void;
}

/** A notice with its action, and the synthesis offered from an empty result or shown under it. */
export function PatientSearchNoticeSection(props: Props): React.JSX.Element {
    const isEmptyResult = props.view.noticeKind === NoticeKind.Empty;
    const isSynthesisViewOnTop = props.synthesisView !== null && props.synthesisView.kind !== SynthesisPhase.Launch;
    const isSynthesisOffered = isEmptyResult && props.synthesisView?.kind === SynthesisPhase.Launch;
    const isSynthesisShown = isEmptyResult && isSynthesisViewOnTop;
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
