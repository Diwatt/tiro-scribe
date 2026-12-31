import { Check, X } from 'lucide-react-native';
import type React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
    ButtonKind,
    GroupedList,
    LargeTitle,
    NavigationBar,
    PatientRow,
    PillButton,
    RoundIconButton,
    ScreenFrame,
    SearchField,
    Text,
} from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { PatientRowView } from '@/ViewModel/Patient/Value/PatientRowView';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import type { AnalysisStage } from '@/ViewModel/Queue/Value/AnalysisStage';
import type { AnalysisStatus } from '@/ViewModel/Queue/Value/AnalysisStatus';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';
import type { AnalysisConfirmation } from '@/ViewModel/Encounter/Analysis/Value/AnalysisConfirmation';

interface Props {
    encounterLabel: string;
    stages: readonly AnalysisStage[];
    status?: AnalysisStatus | null;
    patientConfirmation?: AnalysisConfirmation | null;
    isReadable?: boolean;
    onReadTranscript?: () => void;
    isSelectorOpen?: boolean;
    query?: string;
    patients?: readonly PatientRowView[];
    onBack?: () => void;
    onConfirmAsNewSubject?: () => void;
    onAssignToClosest?: () => void;
    onChooseOtherSubject?: () => void;
    onIdentify?: () => void;
    onSelectSubject?: (patientId: string) => void;
    onCloseSubjectSelector?: () => void;
    onSubjectQueryChange?: (query: string) => void;
}

/** Per-encounter analysis follow-up: the six stages, the queue state and the
 * new-voice confirmation card when a provisional subject waits for the user. */
export function AnalysisScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const status = props.status ?? null;
    const confirmation = props.patientConfirmation ?? null;

    return (
        <View style={STYLES.root}>
            <ScreenFrame>
                <NavigationBar backLabel={LL.shell.back()} onBack={props.onBack} />
                <LargeTitle title={LL.analysis.title()} subtitle={props.encounterLabel} isCompact />
                {props.isReadable === true && props.onReadTranscript !== undefined ? (
                    <PillButton
                        label={LL.analysis.readTranscript()}
                        kind={confirmation === null ? ButtonKind.Primary : ButtonKind.Outline}
                        onPress={props.onReadTranscript}
                    />
                ) : null}
                {status === null ? null : <StatusBanner status={status} />}
                <StageList stages={props.stages} />
                {confirmation === null ? null : (
                    <ConfirmationCard
                        confirmation={confirmation}
                        onConfirmAsNewSubject={props.onConfirmAsNewSubject}
                        onAssignToClosest={props.onAssignToClosest}
                        onChooseOtherSubject={props.onChooseOtherSubject}
                        onIdentify={props.onIdentify}
                    />
                )}
                <Text style={[TypeScale.CAPTION, STYLES.footnote]}>{LL.analysis.footnote()}</Text>
            </ScreenFrame>
            {props.isSelectorOpen === true ? (
                <PatientSelectorSheet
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

interface StatusBannerProps {
    status: AnalysisStatus;
}

/** The queue state above the stages: active (progress) or waiting (ochre). */
function StatusBanner({ status }: StatusBannerProps): React.JSX.Element {
    const isActive = status.isActive();
    const inkStyle = isActive ? STYLES.statusInkActive : STYLES.statusInkWaited;

    return (
        <View style={[STYLES.status, isActive ? STYLES.statusActive : STYLES.statusWaiting]}>
            <Text style={[STYLES.statusTitle, inkStyle]}>{status.title}</Text>
            {status.detail === null ? null : <Text style={[STYLES.statusDetail, inkStyle]}>{status.detail}</Text>}
        </View>
    );
}

interface StageListProps {
    stages: readonly AnalysisStage[];
}

/** The six analysis stages, one dot per stage and a hairline between rows. */
function StageList({ stages }: StageListProps): React.JSX.Element {
    return (
        <View style={STYLES.list}>
            {stages.map((stage, index) => (
                <StageRow key={stage.title} stage={stage} isLast={index === stages.length - 1} />
            ))}
        </View>
    );
}

interface StageRowProps {
    stage: AnalysisStage;
    isLast: boolean;
}

function StageRow({ stage, isLast }: StageRowProps): React.JSX.Element {
    return (
        <View style={[STYLES.stage, isLast ? null : STYLES.line]}>
            <View style={[STYLES.dot, STYLES[stage.state]]}>
                {stage.state === AnalysisStageStatus.Done ? (
                    <Check size={12} color={PaperInk.WHITE} strokeWidth={3.4} />
                ) : null}
                {stage.state === AnalysisStageStatus.Ask ? <Text style={STYLES.question}>?</Text> : null}
            </View>
            <View style={STYLES.flex}>
                <Text style={STYLES.title}>{stage.title}</Text>
                {stage.detail === '' ? null : <Text style={STYLES.detail}>{stage.detail}</Text>}
            </View>
        </View>
    );
}

interface ConfirmationCardProps {
    confirmation: AnalysisConfirmation;
    onConfirmAsNewSubject?: () => void;
    onAssignToClosest?: () => void;
    onChooseOtherSubject?: () => void;
    onIdentify?: () => void;
}

/** New-voice confirmation card: the closest subject, when known, is proposed without certainty. */
function ConfirmationCard({
    confirmation,
    onConfirmAsNewSubject,
    onAssignToClosest,
    onChooseOtherSubject,
    onIdentify,
}: ConfirmationCardProps): React.JSX.Element {
    const { LL } = useLocalization();
    const closestPatientName = confirmation.closestPatientName ?? '';
    const hasClosestPatient = confirmation.hasClosestPatient();

    return (
        <View style={STYLES.confirmation}>
            <Text style={STYLES.confirmationTitle}>{LL.analysis.unknownTitle()}</Text>
            <Text style={STYLES.confirmationBody}>
                {hasClosestPatient
                    ? LL.analysis.unknownBody({ name: closestPatientName })
                    : LL.analysis.unknownBodyNoCandidate()}
            </Text>
            <View style={STYLES.confirmationActions}>
                <PillButton
                    label={LL.analysis.newPatient()}
                    height={Metric.PILL_IN_CARD_HEIGHT}
                    onPress={onConfirmAsNewSubject}
                />
                {hasClosestPatient ? (
                    <PillButton
                        label={LL.analysis.itIs({ name: closestPatientName })}
                        kind={ButtonKind.Outline}
                        height={Metric.PILL_IN_CARD_HEIGHT}
                        onPress={onAssignToClosest}
                    />
                ) : null}
                <PillButton
                    label={hasClosestPatient ? LL.analysis.other() : LL.analysis.chooseSubject()}
                    kind={ButtonKind.Outline}
                    height={Metric.PILL_IN_CARD_HEIGHT}
                    onPress={onChooseOtherSubject}
                />
                {onIdentify === undefined ? null : (
                    <PillButton
                        label={LL.analysis.identify()}
                        kind={ButtonKind.Outline}
                        height={Metric.PILL_IN_CARD_HEIGHT}
                        onPress={onIdentify}
                    />
                )}
            </View>
        </View>
    );
}

interface PatientSelectorSheetProps {
    query?: string;
    patients: readonly PatientRowView[];
    onClose?: () => void;
    onQueryChange?: (query: string) => void;
    onSelectSubject?: (patientId: string) => void;
}

/** Sheet over the confirmed subjects: search field and the subject rows. */
function PatientSelectorSheet({
    query,
    patients,
    onClose,
    onQueryChange,
    onSelectSubject,
}: PatientSelectorSheetProps): React.JSX.Element {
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
                            {LL.patientList.title()}
                        </Text>
                        <RoundIconButton icon={X} label={LL.shell.close()} onPress={onClose} />
                    </View>
                    <SearchField placeholder={LL.patientList.search()} value={query} onChangeText={onQueryChange} />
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
    [AnalysisStageStatus.Ask]: { backgroundColor: PaperInk.OCHRE },
    [AnalysisStageStatus.Done]: { backgroundColor: PaperInk.PROGRESS },
    [AnalysisStageStatus.Running]: { borderWidth: 2, borderColor: PaperInk.PROGRESS },
    [AnalysisStageStatus.Todo]: { borderWidth: 2, borderColor: PaperInk.LINE_STRONG },
    confirmation: {
        gap: 8,
        padding: 16,
        borderRadius: Metric.RADIUS_CARD,
        borderWidth: 2,
        borderColor: PaperInk.OCHRE,
        backgroundColor: PaperInk.CARD,
    },
    confirmationActions: { gap: 8, marginTop: 4 },
    confirmationBody: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_READING },
    confirmationTitle: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    detail: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    flex: { flex: 1, gap: 1 },
    footnote: { paddingHorizontal: 4 },
    grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: PaperInk.LINE_STRONG },
    line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: PaperInk.LINE },
    list: {
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 4,
        borderRadius: Metric.RADIUS_CARD,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    overlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        justifyContent: 'flex-end',
        backgroundColor: PaperInk.SCRIM,
    },
    question: { fontSize: 13, fontWeight: '800', color: PaperInk.WHITE },
    root: { flex: 1 },
    sheet: {
        maxHeight: '92%',
        borderTopLeftRadius: Metric.RADIUS_SHEET,
        borderTopRightRadius: Metric.RADIUS_SHEET,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    sheetContent: { gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    sheetTitle: { color: PaperInk.TEXT },
    stage: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6 },
    status: { gap: 2, padding: 14, borderRadius: Metric.RADIUS_CARD },
    statusActive: { backgroundColor: PaperInk.PROGRESS_SOFT },
    statusDetail: { fontSize: 13, lineHeight: 18 },
    statusInkActive: { color: PaperInk.PROGRESS_INK },
    statusInkWaited: { color: PaperInk.PENDING_INK },
    statusTitle: { fontSize: 15, fontWeight: '600' },
    statusWaiting: { backgroundColor: PaperInk.PENDING_SOFT },
    title: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
