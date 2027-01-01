import { CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { LargeTitle, NavigationBar, Notice, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { ChoiceList } from './ChoiceList';
import { NamingFooter } from './NamingFooter';
import { NamingZone } from './NamingZone';
import { PatientSelector } from './PatientSelector';
import { RecapCard } from './RecapCard';

interface Props {
    encounterTitle: string;
    durationLabel: string;
    summaryParagraphs: readonly string[];
    closestPatientName?: string | null;
    closestPatient?: PatientPreviewView | null;
    pseudonym: string;
    isProvisional: boolean;
    isSelectorOpen?: boolean;
    query?: string;
    patients?: readonly PatientPreviewView[];
    isNameZoneOpen?: boolean;
    proposals?: readonly string[];
    isGenerating?: boolean;
    selectedProposal?: string | null;
    freeName?: string;
    chosenName?: string | null;
    isBusy?: boolean;
    error?: string | null;
    onBack?: () => void;
    onAssignToClosest?: () => void;
    onChooseOtherPatient?: () => void;
    onSelectPatient?: (patientId: string) => void;
    onClosePatientSelector?: () => void;
    onPatientQueryChange?: (query: string) => void;
    onOpenNameZone?: () => void;
    onSelectProposal?: (name: string) => void;
    onFreeNameChange?: (value: string) => void;
    onRegenerateNames?: () => void;
    onUseName?: () => void;
    onKeepPseudonym?: () => void;
}

/** Patient identification: what was said, then whose voice it is, then a symbolic name once it is a new patient. */
export function PatientIdentificationScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isNaming = props.isNameZoneOpen === true || !props.isProvisional;
    const isBusy = props.isBusy === true;

    return (
        <View style={STYLES.root}>
            <ScreenFrame
                footer={
                    isNaming ? (
                        <NamingFooter
                            chosenName={props.chosenName ?? null}
                            pseudonym={props.pseudonym}
                            isBusy={isBusy}
                            onUseName={props.onUseName}
                            onKeepPseudonym={props.onKeepPseudonym}
                        />
                    ) : undefined
                }
            >
                <NavigationBar backLabel={LL.shell.back()} onBack={props.onBack} />
                <LargeTitle
                    title={LL.patientIdentification.title()}
                    subtitle={`${props.encounterTitle} · ${props.durationLabel}`}
                    isCompact
                />
                <RecapCard paragraphs={props.summaryParagraphs} />
                {isNaming ? (
                    <NamingZone
                        pseudonym={props.pseudonym}
                        proposals={props.proposals ?? []}
                        isGenerating={props.isGenerating === true}
                        selectedProposal={props.selectedProposal ?? null}
                        freeName={props.freeName ?? ''}
                        isBusy={isBusy}
                        onSelectProposal={props.onSelectProposal}
                        onFreeNameChange={props.onFreeNameChange}
                        onRegenerateNames={props.onRegenerateNames}
                    />
                ) : (
                    <ChoiceList
                        closestPatientName={props.closestPatientName ?? null}
                        closestPatient={props.closestPatient ?? null}
                        onAssignToClosest={props.onAssignToClosest}
                        onChooseOtherPatient={props.onChooseOtherPatient}
                        onOpenNameZone={props.onOpenNameZone}
                    />
                )}
                {props.error == null ? null : <Notice text={props.error} icon={CircleAlert} tone={Tone.Danger} />}
                {isNaming ? null : <Text style={STYLES.footnote}>{LL.patientIdentification.footnote()}</Text>}
            </ScreenFrame>
            {props.isSelectorOpen === true ? (
                <PatientSelector
                    query={props.query}
                    patients={props.patients ?? []}
                    onClose={props.onClosePatientSelector}
                    onQueryChange={props.onPatientQueryChange}
                    onSelectPatient={props.onSelectPatient}
                />
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    footnote: { paddingHorizontal: 4, fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED },
    root: { flex: 1 },
});
