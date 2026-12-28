import type React from 'react';
import type { SubjectPassageReading, SubjectPreparationReading, SubjectSearchReading } from '@/ViewData';
import { SubjectSearchViewKind } from '@/ViewData';
import { SubjectAskScreen } from './SubjectAskScreen';
import { SubjectEvolutionScreen } from './SubjectEvolutionScreen';
import { SubjectNoticeScreen } from './SubjectNoticeScreen';
import { SubjectPassagesScreen } from './SubjectPassagesScreen';

interface Props {
    reading: SubjectSearchReading;
    question: string;
    isPassagesExpanded: boolean;
    preparation: SubjectPreparationReading | null;
    onQuestionChange: (text: string) => void;
    onAsk: () => void;
    onPickExample: (example: string) => void;
    onBack: () => void;
    onToggleExpanded: () => void;
    onOpenPassage: (passage: SubjectPassageReading) => void;
    onOpenEvolution: () => void;
    onOpenEncounterPassages: (encounterId: string) => void;
    onRetry: () => void;
}

/** Subject search screen (G4, G5, G6 and secondary states): renders the screen
 * matching the active view kind and forwards its events. */
export function SubjectSearchScreen(props: Props): React.JSX.Element {
    const reading = props.reading;
    switch (reading.kind) {
        case SubjectSearchViewKind.Ask:
            return (
                <SubjectAskScreen
                    view={reading}
                    question={props.question}
                    preparation={props.preparation}
                    onChangeQuestion={props.onQuestionChange}
                    onAsk={props.onAsk}
                    onPickExample={props.onPickExample}
                    onBack={props.onBack}
                />
            );
        case SubjectSearchViewKind.Passages:
            return (
                <SubjectPassagesScreen
                    view={reading}
                    isExpanded={props.isPassagesExpanded}
                    preparation={props.preparation}
                    onToggleExpanded={props.onToggleExpanded}
                    onOpenPassage={props.onOpenPassage}
                    onOpenEvolution={props.onOpenEvolution}
                    onBack={props.onBack}
                />
            );
        case SubjectSearchViewKind.Evolution:
            return (
                <SubjectEvolutionScreen
                    view={reading}
                    preparation={props.preparation}
                    onOpenPassage={props.onOpenPassage}
                    onOpenEncounterPassages={props.onOpenEncounterPassages}
                    onBack={props.onBack}
                />
            );
        case SubjectSearchViewKind.Notice:
            return (
                <SubjectNoticeScreen view={reading} onBack={props.onBack} onPrimaryAction={props.onRetry} />
            );
    }
}
