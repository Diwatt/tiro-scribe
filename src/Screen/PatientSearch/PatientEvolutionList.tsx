import type React from 'react';
import type { EvolutionView } from '@/ViewModel/PatientSearch/Value/EvolutionView';
import type { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';
import { PatientEvolutionEntry } from './PatientEvolutionEntry';
import { PatientResultHeading } from './PatientResultHeading';

interface Props {
    view: EvolutionView;
    onOpenPassage?: (passage: PassageView) => void;
    onSeePassages?: (encounterId: string) => void;
}

/** The results in date order: every encounter of the subject, absences included. */
export function PatientEvolutionList({ view, onOpenPassage, onSeePassages }: Props): React.JSX.Element {
    return (
        <>
            <PatientResultHeading title={view.title} detail={view.firstLastLabel} />
            {view.entries.map((entry) => (
                <PatientEvolutionEntry
                    key={entry.id}
                    entry={entry}
                    onOpenPassage={onOpenPassage}
                    onSeePassages={onSeePassages}
                />
            ))}
        </>
    );
}
