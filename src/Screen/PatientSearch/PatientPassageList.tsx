import type React from 'react';
import type { ReactNode } from 'react';
import { ButtonKind, PillButton } from '@/Components';
import { Metric } from '@/theme/Metric';
import type { PassagesView } from '@/ViewModel/PatientSearch/Value/PassagesView';
import type { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';
import { PatientPassageCard } from './PatientPassageCard';
import { PatientResultHeading } from './PatientResultHeading';

interface Props {
    view: PassagesView;
    isExpanded: boolean;
    synthesis?: ReactNode;
    onToggleExpanded?: () => void;
    onOpenPassage?: (passage: PassageView) => void;
}

/** The ranked passages: counts, the first three cards, then the others on demand. */
export function PatientPassageList({
    view,
    isExpanded,
    synthesis,
    onToggleExpanded,
    onOpenPassage,
}: Props): React.JSX.Element {
    const remainingLabel = view.getRemainingLabel(isExpanded);

    return (
        <>
            <PatientResultHeading title={view.title} detail={view.periodLabel} />
            {view.getVisiblePassages(isExpanded).map((passage) => (
                <PatientPassageCard key={passage.target.chunkId} passage={passage} onOpen={onOpenPassage} />
            ))}
            {remainingLabel === null ? null : (
                <PillButton
                    label={remainingLabel}
                    kind={ButtonKind.Outline}
                    height={Metric.PILL_IN_CARD_HEIGHT}
                    onPress={onToggleExpanded}
                />
            )}
            {synthesis}
        </>
    );
}
