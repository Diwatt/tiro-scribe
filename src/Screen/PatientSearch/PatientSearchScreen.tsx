import type React from 'react';
import type { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';
import type { PreparationView } from '@/ViewModel/PatientSearch/Value/PreparationView';
import type { PatientSearchView } from '@/ViewModel/PatientSearch/Value/PatientSearchView';
import { PatientSearchViewKind } from '@/ViewModel/PatientSearch/Value/PatientSearchViewKind';
import { PatientAskScreen } from './PatientAskScreen';
import { PatientEvolutionScreen } from './PatientEvolutionScreen';
import { PatientNoticeScreen } from './PatientNoticeScreen';
import { PatientPassagesScreen } from './PatientPassagesScreen';

interface Props {
    view: PatientSearchView;
    question: string;
    isPassagesExpanded: boolean;
    isSearching: boolean;
    preparation: PreparationView | null;
    onQuestionChange: (text: string) => void;
    onAsk: () => void;
    onPickExample: (example: string) => void;
    onBack: () => void;
    onToggleExpanded: () => void;
    onOpenPassage: (passage: PassageView) => void;
    onOpenEvolution: () => void;
    onOpenEncounterPassages: (encounterId: string) => void;
    onRetry: () => void;
}

/** Subject search screen (G4, G5, G6 and secondary states): renders the screen
 * matching the active view kind and forwards its events. */
export function PatientSearchScreen(props: Props): React.JSX.Element {
    const view = props.view;
    switch (view.kind) {
        case PatientSearchViewKind.Ask:
            return (
                <PatientAskScreen
                    view={view}
                    question={props.question}
                    isSearching={props.isSearching}
                    preparation={props.preparation}
                    onChangeQuestion={props.onQuestionChange}
                    onAsk={props.onAsk}
                    onPickExample={props.onPickExample}
                    onBack={props.onBack}
                />
            );
        case PatientSearchViewKind.Passages:
            return (
                <PatientPassagesScreen
                    view={view}
                    isExpanded={props.isPassagesExpanded}
                    preparation={props.preparation}
                    onToggleExpanded={props.onToggleExpanded}
                    onOpenPassage={props.onOpenPassage}
                    onOpenEvolution={props.onOpenEvolution}
                    onBack={props.onBack}
                />
            );
        case PatientSearchViewKind.Evolution:
            return (
                <PatientEvolutionScreen
                    view={view}
                    preparation={props.preparation}
                    onOpenPassage={props.onOpenPassage}
                    onOpenEncounterPassages={props.onOpenEncounterPassages}
                    onBack={props.onBack}
                />
            );
        case PatientSearchViewKind.Notice:
            return (
                <PatientNoticeScreen view={view} onBack={props.onBack} onPrimaryAction={props.onRetry} />
            );
    }
}
