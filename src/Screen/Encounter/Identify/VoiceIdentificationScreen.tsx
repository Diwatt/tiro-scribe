import { CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { LargeTitle, NavigationBar, Notice, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { PatientRowView } from '@/ViewModel/Patient/Value/PatientRowView';
import { ChoiceList } from './ChoiceList';
import { NamingFooter } from './NamingFooter';
import { NamingZone } from './NamingZone';
import { RecapCard } from './RecapCard';
import { SubjectSelector } from './SubjectSelector';

interface Props {
    encounterTitle: string;
    durationLabel: string;
    summaryParagraphs: readonly string[];
    closestPatientName?: string | null;
    closestPatient?: PatientRowView | null;
    pseudonym: string;
    isProvisional: boolean;
    isSelectorOpen?: boolean;
    query?: string;
    patients?: readonly PatientRowView[];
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
    onChooseOtherSubject?: () => void;
    onSelectSubject?: (patientId: string) => void;
    onCloseSubjectSelector?: () => void;
    onSubjectQueryChange?: (query: string) => void;
    onOpenNameZone?: () => void;
    onSelectProposal?: (name: string) => void;
    onFreeNameChange?: (value: string) => void;
    onRegenerateNames?: () => void;
    onUseName?: () => void;
    onKeepPseudonym?: () => void;
}

/** Voice identification: what was said, then whose voice it is, then a symbolic name once it is a new subject. */
export function VoiceIdentificationScreen(props: Props): React.JSX.Element {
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
                    title={LL.voiceIdentification.title()}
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
                        onChooseOtherSubject={props.onChooseOtherSubject}
                        onOpenNameZone={props.onOpenNameZone}
                    />
                )}
                {props.error == null ? null : <Notice text={props.error} icon={CircleAlert} tone={Tone.Danger} />}
                {isNaming ? null : <Text style={STYLES.footnote}>{LL.voiceIdentification.footnote()}</Text>}
            </ScreenFrame>
            {props.isSelectorOpen === true ? (
                <SubjectSelector
                    query={props.query}
                    patients={props.patients ?? []}
                    onClose={props.onCloseSubjectSelector}
                    onQueryChange={props.onSubjectQueryChange}
                    onSelectSubject={props.onSelectSubject}
                />
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    footnote: { paddingHorizontal: 4, fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED },
    root: { flex: 1 },
});
