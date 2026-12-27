import { Check, X } from 'lucide-react-native';
import type React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { PatientRow } from '@/Components';
import {
    ButtonKind,
    GroupedList,
    LargeTitle,
    NavigationBar,
    PillButton,
    RoundIconButton,
    ScreenFrame,
    SearchField,
    Text,
} from '@/Components';
import { useLocalization } from '@/Localization';
import { type AnalysisStage, AnalysisStatus, type PatientSummary, StageState } from '@/ViewData';
import type { EncounterAnalysisConfirmation } from '@/State/Encounter/EncounterAnalysisConfirmation';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    encounterLabel: string;
    stages: readonly AnalysisStage[];
    status?: AnalysisStatus | null;
    subjectConfirmation?: EncounterAnalysisConfirmation | null;
    isSelectorOpen?: boolean;
    query?: string;
    patients?: readonly PatientSummary[];
    onBack?: () => void;
    onConfirmAsNewSubject?: () => void;
    onAssignToClosest?: () => void;
    onChooseOtherSubject?: () => void;
    onSelectSubject?: (patientId: string) => void;
    onCloseSubjectSelector?: () => void;
    onSubjectQueryChange?: (query: string) => void;
}

/** Per-encounter analysis follow-up: the six stages, the queue state and the
 * new-voice confirmation card when a provisional subject waits for the user. */
export function AnalysisScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const status = props.status ?? null;
    const confirmation = props.subjectConfirmation ?? null;
    const patients = props.patients ?? [];

    return (
        <View style={STYLES.root}>
            <ScreenFrame>
                <NavigationBar backLabel={LL.shell.back()} onBack={props.onBack} />
                <LargeTitle title={LL.analysis.title()} subtitle={props.encounterLabel} isCompact />
                {status === null ? null : (
                    <View style={[STYLES.status, status.isActive() ? STYLES.statusActive : STYLES.statusWaiting]}>
                        <Text
                            style={[
                                STYLES.statusTitle,
                                status.isActive() ? STYLES.statusInkActive : STYLES.statusInkWaited,
                            ]}
                        >
                            {status.title}
                        </Text>
                        {status.detail === null ? null : (
                            <Text
                                style={[
                                    STYLES.statusDetail,
                                    status.isActive() ? STYLES.statusInkActive : STYLES.statusInkWaited,
                                ]}
                            >
                                {status.detail}
                            </Text>
                        )}
                    </View>
                )}
                <View style={STYLES.list}>
                    {props.stages.map((stage, index) => (
                        <View
                            key={stage.title}
                            style={[STYLES.stage, index < props.stages.length - 1 && STYLES.line]}
                        >
                            <View style={[STYLES.dot, STYLES[stage.state]]}>
                                {stage.state === StageState.Done ? (
                                    <Check size={12} color={PaperInk.WHITE} strokeWidth={3.4} />
                                ) : null}
                                {stage.state === StageState.Ask ? <Text style={STYLES.question}>?</Text> : null}
                            </View>
                            <View style={STYLES.flex}>
                                <Text style={STYLES.title}>{stage.title}</Text>
                                {stage.detail === '' ? null : <Text style={STYLES.detail}>{stage.detail}</Text>}
                            </View>
                        </View>
                    ))}
                </View>
                {confirmation === null ? null : (
                    <View style={STYLES.confirmation}>
                        <Text style={STYLES.confirmationTitle}>{LL.analysis.unknownTitle()}</Text>
                        <Text style={STYLES.confirmationBody}>
                            {confirmation.hasClosestPatient()
                                ? LL.analysis.unknownBody({ name: confirmation.closestPatientName ?? '' })
                                : LL.analysis.unknownBodyNoCandidate()}
                        </Text>
                        <View style={STYLES.confirmationActions}>
                            <PillButton
                                label={LL.analysis.newPatient()}
                                height={Metric.PILL_IN_CARD_HEIGHT}
                                onPress={props.onConfirmAsNewSubject}
                            />
                            {confirmation.hasClosestPatient() ? (
                                <PillButton
                                    label={LL.analysis.itIs({ name: confirmation.closestPatientName ?? '' })}
                                    kind={ButtonKind.Outline}
                                    height={Metric.PILL_IN_CARD_HEIGHT}
                                    onPress={props.onAssignToClosest}
                                />
                            ) : null}
                            <PillButton
                                label={
                                    confirmation.hasClosestPatient() ? LL.analysis.other() : LL.analysis.chooseSubject()
                                }
                                kind={ButtonKind.Outline}
                                height={Metric.PILL_IN_CARD_HEIGHT}
                                onPress={props.onChooseOtherSubject}
                            />
                        </View>
                    </View>
                )}
                <Text style={[TypeScale.CAPTION, STYLES.footnote]}>{LL.analysis.footnote()}</Text>
            </ScreenFrame>
            {props.isSelectorOpen === true ? (
                <View style={STYLES.overlay}>
                    <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={props.onCloseSubjectSelector}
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
                                <RoundIconButton
                                    icon={X}
                                    label={LL.shell.close()}
                                    onPress={props.onCloseSubjectSelector}
                                />
                            </View>
                            <SearchField
                                placeholder={LL.patientList.search()}
                                value={props.query}
                                onChangeText={props.onSubjectQueryChange}
                            />
                            {patients.length === 0 ? (
                                <Text style={STYLES.empty}>{LL.patientList.empty()}</Text>
                            ) : (
                                <GroupedList>
                                    {patients.map((patient) => (
                                        <PatientRow
                                            key={patient.id}
                                            patient={patient}
                                            onPress={props.onSelectSubject}
                                        />
                                    ))}
                                </GroupedList>
                            )}
                        </ScrollView>
                    </View>
                </View>
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    [StageState.Ask]: { backgroundColor: PaperInk.OCHRE },
    [StageState.Done]: { backgroundColor: PaperInk.PROGRESS },
    [StageState.Running]: { borderWidth: 2, borderColor: PaperInk.PROGRESS },
    [StageState.Todo]: { borderWidth: 2, borderColor: PaperInk.LINE_STRONG },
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
