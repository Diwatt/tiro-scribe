import type React from 'react';
import { SectionLabel } from '@/Components';
import { useLocalization } from '@/Localization';
import { ObstacleKind } from '@/ViewModel/PatientSearch/Synthesis/Value/ObstacleKind';
import type { SourceView } from '@/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import type { SynthesisView } from '@/ViewModel/PatientSearch/Synthesis/Value/SynthesisView';
import { SynthesisPhase } from '@/ViewModel/PatientSearch/Value/SynthesisPhase';
import { AnswerCard } from './Synthesis/AnswerCard';
import { LaunchCard } from './Synthesis/LaunchCard';
import { ProgressCard } from './Synthesis/ProgressCard';
import { UnavailableCard } from './Synthesis/UnavailableCard';

interface Props {
    view: SynthesisView;
    onLaunch?: () => void;
    onUseSummaries?: () => void;
    onCancel?: () => void;
    onOpenSource?: (source: SourceView) => void;
    onOpenModels?: () => void;
}

/** The on-demand synthesis, whatever its phase. */
export function SynthesisSection(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const view = props.view;

    return (
        <>
            <SectionLabel label={LL.synthesis.section()} />
            {view.kind === SynthesisPhase.Launch ? (
                <LaunchCard view={view} onLaunch={props.onLaunch} onUseSummaries={props.onUseSummaries} />
            ) : null}
            {view.kind === SynthesisPhase.Progress ? <ProgressCard view={view} onCancel={props.onCancel} /> : null}
            {view.kind === SynthesisPhase.Answer ? <AnswerCard view={view} onOpenSource={props.onOpenSource} /> : null}
            {view.kind === SynthesisPhase.Unavailable ? (
                <UnavailableCard
                    view={view}
                    onAction={view.obstacle === ObstacleKind.ModelMissing ? props.onOpenModels : props.onLaunch}
                />
            ) : null}
        </>
    );
}
