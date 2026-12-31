import { Check, ChevronRight, CircleAlert, X } from 'lucide-react-native';
import type React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { PatientRow } from '@/Components';
import {
    ButtonKind,
    GroupedList,
    LargeTitle,
    NavigationBar,
    Notice,
    PillButton,
    RoundIconButton,
    ScreenFrame,
    SearchField,
    SectionLabel,
    Text,
} from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { Typeface } from '@/theme/Typeface';
import { TypeScale } from '@/theme/TypeScale';
import type { PatientRowView } from '@/ViewModel/Patient/Value/PatientRowView';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';

interface Props {
    encounterTitle: string;
    durationLabel: string;
    summaryParagraphs: readonly string[];
    closestPatientName?: string | null;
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

const LOADING_ROWS = [0, 1, 2] as const;

/** Voice identification in three zones: the session recap, the association to a
 * confirmed subject, then the new-subject naming path (therapist validation). */
export function VoiceIdentificationScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const showNameZone = props.isNameZoneOpen === true || !props.isProvisional;

    return (
        <View style={STYLES.root}>
            <ScreenFrame
                footer={
                    showNameZone ? (
                        <NameZoneFooter
                            chosenName={props.chosenName ?? null}
                            pseudonym={props.pseudonym}
                            isBusy={props.isBusy === true}
                            onUseName={props.onUseName}
                            onKeepPseudonym={props.onKeepPseudonym}
                        />
                    ) : undefined
                }
            >
                <NavigationBar backLabel={LL.shell.back()} onBack={props.onBack} />
                <LargeTitle title={LL.voiceIdentification.title()} isCompact />
                <Recap
                    encounterTitle={props.encounterTitle}
                    durationLabel={props.durationLabel}
                    paragraphs={props.summaryParagraphs}
                />
                {props.isProvisional ? (
                    <Association
                        closestPatientName={props.closestPatientName ?? null}
                        onAssignToClosest={props.onAssignToClosest}
                        onChooseOtherSubject={props.onChooseOtherSubject}
                        onOpenNameZone={props.onOpenNameZone}
                    />
                ) : null}
                {showNameZone ? (
                    <NamingZone
                        proposals={props.proposals ?? []}
                        isGenerating={props.isGenerating === true}
                        selectedProposal={props.selectedProposal ?? null}
                        freeName={props.freeName ?? ''}
                        isBusy={props.isBusy === true}
                        onSelectProposal={props.onSelectProposal}
                        onFreeNameChange={props.onFreeNameChange}
                        onRegenerateNames={props.onRegenerateNames}
                    />
                ) : null}
                {props.error == null ? null : <Notice text={props.error} icon={CircleAlert} tone={Tone.Danger} />}
            </ScreenFrame>
            {props.isSelectorOpen === true ? (
                <PatientSelector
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

interface RecapProps {
    encounterTitle: string;
    durationLabel: string;
    paragraphs: readonly string[];
}

/** Zone 1: the session date, duration and full summary as context. */
function Recap({ encounterTitle, durationLabel, paragraphs }: RecapProps): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.recap}>
            <Text style={STYLES.meta}>
                {encounterTitle} · {durationLabel}
            </Text>
            {paragraphs.length === 0 ? (
                <Text style={TypeScale.CAPTION}>{LL.voiceIdentification.summaryMissing()}</Text>
            ) : (
                paragraphs.map((paragraph, index) => (
                    <Text key={`summary-${String(index)}`} style={STYLES.summary}>
                        {paragraph}
                    </Text>
                ))
            )}
        </View>
    );
}

interface AssociationProps {
    closestPatientName: string | null;
    onAssignToClosest?: () => void;
    onChooseOtherSubject?: () => void;
    onOpenNameZone?: () => void;
}

/** Zone 2: three rows of equal weight, no primary button. */
function Association({
    closestPatientName,
    onAssignToClosest,
    onChooseOtherSubject,
    onOpenNameZone,
}: AssociationProps): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <>
            <SectionLabel label={LL.voiceIdentification.associationTitle()} />
            <GroupedList>
                {closestPatientName === null ? null : (
                    <AssociationRow
                        label={LL.voiceIdentification.itIs({ name: closestPatientName })}
                        onPress={onAssignToClosest}
                    />
                )}
                <AssociationRow label={LL.voiceIdentification.chooseOther()} onPress={onChooseOtherSubject} />
                <AssociationRow label={LL.voiceIdentification.noneOfThem()} onPress={onOpenNameZone} />
            </GroupedList>
        </>
    );
}

interface AssociationRowProps {
    label: string;
    onPress?: () => void;
}

/** One association choice: same visual weight as its neighbours, no primary button. */
function AssociationRow({ label, onPress }: AssociationRowProps): React.JSX.Element {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            style={({ pressed }) => [STYLES.row, pressed && STYLES.rowPressed]}
        >
            <Text style={STYLES.rowLabel}>{label}</Text>
            <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
        </Pressable>
    );
}

interface NamingZoneProps {
    proposals: readonly string[];
    isGenerating: boolean;
    selectedProposal: string | null;
    freeName: string;
    isBusy: boolean;
    onSelectProposal?: (name: string) => void;
    onFreeNameChange?: (value: string) => void;
    onRegenerateNames?: () => void;
}

/** Zone 3: the three suggested pseudonyms, regeneration and the free field. */
function NamingZone({
    proposals,
    isGenerating,
    selectedProposal,
    freeName,
    isBusy,
    onSelectProposal,
    onFreeNameChange,
    onRegenerateNames,
}: NamingZoneProps): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <>
            <SectionLabel label={LL.voiceIdentification.nameTitle()} />
            <Text style={TypeScale.CAPTION}>{LL.voiceIdentification.nameHint()}</Text>
            <NameProposals
                isGenerating={isGenerating}
                proposals={proposals}
                selectedProposal={selectedProposal}
                onSelectProposal={onSelectProposal}
            />
            {isGenerating ? null : (
                <PillButton
                    label={LL.voiceIdentification.regenerate()}
                    kind={ButtonKind.Outline}
                    height={Metric.PILL_IN_CARD_HEIGHT}
                    onPress={onRegenerateNames}
                    isDisabled={isBusy}
                />
            )}
            <TextInput
                value={freeName}
                onChangeText={onFreeNameChange}
                placeholder={LL.voiceIdentification.freeNamePlaceholder()}
                placeholderTextColor={PaperInk.TEXT_MUTED}
                accessibilityLabel={LL.voiceIdentification.freeNamePlaceholder()}
                maxLength={60}
                style={Typeface.resolve(STYLES.input)}
            />
        </>
    );
}

interface NameZoneFooterProps {
    chosenName: string | null;
    pseudonym: string;
    isBusy: boolean;
    onUseName?: () => void;
    onKeepPseudonym?: () => void;
}

/** Explicit validation: nothing is written before « Utiliser » or « Garder ». */
function NameZoneFooter({
    chosenName,
    pseudonym,
    isBusy,
    onUseName,
    onKeepPseudonym,
}: NameZoneFooterProps): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <>
            <PillButton
                label={LL.voiceIdentification.useName({ name: chosenName ?? '' })}
                onPress={onUseName}
                isDisabled={chosenName === null || isBusy}
            />
            <PillButton
                label={LL.voiceIdentification.keep({ name: pseudonym })}
                kind={ButtonKind.Outline}
                onPress={onKeepPseudonym}
                isDisabled={isBusy}
            />
        </>
    );
}

interface NameProposalsProps {
    isGenerating: boolean;
    proposals: readonly string[];
    selectedProposal: string | null;
    onSelectProposal?: (name: string) => void;
}

/** The three suggested names: three waiting rows while generating, nothing when
 * no proposal came back (the free field stays the only path). */
function NameProposals({
    isGenerating,
    proposals,
    selectedProposal,
    onSelectProposal,
}: NameProposalsProps): React.JSX.Element | null {
    const { LL } = useLocalization();
    if (isGenerating) {
        return (
            <GroupedList>
                {LOADING_ROWS.map((index) => (
                    <View key={`loading-${String(index)}`} style={STYLES.row}>
                        <ActivityIndicator size="small" color={PaperInk.TEXT_MUTED} />
                        <Text style={STYLES.rowMuted}>{LL.voiceIdentification.namesLoading()}</Text>
                    </View>
                ))}
            </GroupedList>
        );
    }
    if (proposals.length === 0) {
        return <Text style={TypeScale.CAPTION}>{LL.voiceIdentification.noProposal()}</Text>;
    }

    return (
        <GroupedList>
            {proposals.map((name) => (
                <ProposalRow
                    key={name}
                    name={name}
                    isSelected={name === selectedProposal}
                    onSelectProposal={onSelectProposal}
                />
            ))}
        </GroupedList>
    );
}

interface ProposalRowProps {
    name: string;
    isSelected: boolean;
    onSelectProposal?: (name: string) => void;
}

function ProposalRow({ name, isSelected, onSelectProposal }: ProposalRowProps): React.JSX.Element {
    return (
        <Pressable
            onPress={() => onSelectProposal?.(name)}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            style={({ pressed }) => [STYLES.row, pressed && STYLES.rowPressed]}
        >
            <Text style={STYLES.rowLabel}>{name}</Text>
            {isSelected ? <Check size={18} color={PaperInk.PROGRESS} strokeWidth={2.6} /> : null}
        </Pressable>
    );
}

interface PatientSelectorProps {
    query?: string;
    patients: readonly PatientRowView[];
    onClose?: () => void;
    onQueryChange?: (query: string) => void;
    onSelectSubject?: (patientId: string) => void;
}

/** Sheet over the confirmed subjects: search field and the subject rows. */
function PatientSelector({
    query,
    patients,
    onClose,
    onQueryChange,
    onSelectSubject,
}: PatientSelectorProps): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.overlay}>
            <Pressable
                style={StyleSheet.absoluteFill}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={LL.shell.close()}
            />
            <View style={STYLES.sheet}>
                <ScrollView contentContainerStyle={STYLES.sheetContent} showsVerticalScrollIndicator={false}>
                    <View style={STYLES.grabber} />
                    <View style={STYLES.sheetHeader}>
                        <Text style={STYLES.sheetTitle} accessibilityRole="header">
                            {LL.voiceIdentification.selectorTitle()}
                        </Text>
                        <RoundIconButton icon={X} label={LL.shell.close()} onPress={onClose} />
                    </View>
                    <SearchField
                        placeholder={LL.voiceIdentification.searchPlaceholder()}
                        value={query}
                        onChangeText={onQueryChange}
                    />
                    {patients.length === 0 ? (
                        <Text style={STYLES.empty}>{LL.patientList.empty()}</Text>
                    ) : (
                        <GroupedList>
                            {patients.map((patient) => (
                                                                <PatientRow
                                    key={patient.id}
                                    patientId={patient.id}
                                    patientInitial={patient.patientInitial}
                                    name={patient.name}
                                    lastSeen={patient.lastSeen}
                                    meta={patient.meta}
                                    statusLabel={patient.hasStatus() ? patient.statusLabel : null}
                                    statusTone={patient.status === PatientStatus.NewVoice ? Tone.Ochre : Tone.Accent}
                                    onPress={onSelectSubject}
                                />
                            ))}
                        </GroupedList>
                    )}
                </ScrollView>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: PaperInk.LINE_STRONG },
    input: {
        minHeight: Metric.TOUCH,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: Metric.RADIUS_SMALL,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
        fontSize: 16,
        color: PaperInk.TEXT,
    },
    meta: { fontSize: 14, color: PaperInk.TEXT_MUTED },
    overlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        justifyContent: 'flex-end',
        backgroundColor: PaperInk.SCRIM,
    },
    recap: { gap: 8, paddingHorizontal: 4 },
    root: { flex: 1 },
    row: {
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 10,
    },
    rowLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    rowMuted: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    rowPressed: { backgroundColor: PaperInk.PAPER },
    sheet: {
        maxHeight: '92%',
        borderTopLeftRadius: Metric.RADIUS_SHEET,
        borderTopRightRadius: Metric.RADIUS_SHEET,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    sheetContent: { gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    sheetTitle: { color: PaperInk.TEXT, fontSize: 17, fontWeight: '600' },
    summary: { fontSize: 16, lineHeight: 24, color: PaperInk.TEXT_READING },
});
