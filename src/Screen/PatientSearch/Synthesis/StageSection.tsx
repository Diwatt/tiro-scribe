import type React from 'react';
import { SectionLabel, Tag } from '@/Components';
import { useLocalization } from '@/Localization';
import { Tone } from '@/theme/Tone';
import { ObstacleKind } from '@/ViewModel/PatientSearch/Synthesis/Value/ObstacleKind';
import type { SourceView } from '@/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import { StageKind } from '@/ViewModel/PatientSearch/Synthesis/Value/StageKind';
import type { StageView } from '@/ViewModel/PatientSearch/Synthesis/Value/StageView';
import { AnswerCard } from './AnswerCard';
import { LaunchCard } from './LaunchCard';
import { ProgressCard } from './ProgressCard';
import { UnavailableCard } from './UnavailableCard';

interface Props {
    view: StageView;
    onLaunch?: () => void;
    onUseSummaries?: () => void;
    onCancel?: () => void;
    onOpenSource?: (source: SourceView) => void;
    onOpenModels?: () => void;
}

/** The on-demand synthesis, whatever its stage. TODO(data): the sample tag goes with AnswerSample. */
export function StageSection(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const view = props.view;

    return (
        <>
            <SectionLabel label={LL.synthesis.section()} />
            <Tag label={LL.sampleContent.tag()} tone={Tone.Pending} />
            {view.kind === StageKind.Launch ? (
                <LaunchCard view={view} onLaunch={props.onLaunch} onUseSummaries={props.onUseSummaries} />
            ) : null}
            {view.kind === StageKind.Progress ? <ProgressCard view={view} onCancel={props.onCancel} /> : null}
            {view.kind === StageKind.Answer ? <AnswerCard view={view} onOpenSource={props.onOpenSource} /> : null}
            {view.kind === StageKind.Unavailable ? (
                <UnavailableCard
                    view={view}
                    onAction={view.obstacle === ObstacleKind.ModelMissing ? props.onOpenModels : props.onLaunch}
                />
            ) : null}
        </>
    );
}
