import { ArrowLeft, Check, X } from 'lucide-react-native';
import type React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PatientRow } from '@/Components';
import {
    GroupedList,
    PillButton,
    RoundIconButton,
    SearchField,
    SegmentedControl,
    SwitchRow,
    Tag,
    TagSize,
    Text,
} from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { PatientSummary } from '@/Screen/Display';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectColor } from '@/theme/SubjectColor';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    isManual: boolean;
    hasPatients: boolean;
    patient?: PatientSummary;
    lastSummary?: string;
    checks: readonly string[];
    isSelectorOpen?: boolean;
    patients?: readonly PatientSummary[];
    query?: string;
    isDoNotDisturb?: boolean;
    onModeChange?: (isManual: boolean) => void;
    onChangePatient?: () => void;
    onSelectPatient?: (patientId: string) => void;
    onCloseSelector?: () => void;
    onQueryChange?: (query: string) => void;
    onDoNotDisturbChange?: (isOn: boolean) => void;
    onStart?: () => void;
    onClose?: () => void;
}

/** Bottom sheet before recording: subject (automatic or chosen in place), real checks, start. */
export function PreEncounterSheet(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const insets = useSafeAreaInsets();
    const patients = props.patients ?? [];
    const isSelectorOpen = props.isSelectorOpen ?? false;

    return (
        <View style={STYLES.backdrop}>
            <Pressable
                style={StyleSheet.absoluteFill}
                onPress={props.onClose}
                accessibilityRole="button"
                accessibilityLabel={LL.shell.close()}
            />
            <View style={STYLES.sheet}>
                <ScrollView
                    contentContainerStyle={[STYLES.content, { paddingBottom: insets.bottom + 20 }]}
                    showsVerticalScrollIndicator={false}
                >
                    <View style={STYLES.grabber} />
                    <View style={STYLES.header}>
                        <Text style={[TypeScale.TITLE, STYLES.title]}>{LL.preEncounter.title()}</Text>
                        <RoundIconButton icon={X} label={LL.shell.close()} onPress={props.onClose} />
                    </View>
                    {isSelectorOpen ? (
                        <View style={STYLES.selector}>
                            <View style={STYLES.selectorHeader}>
                                <RoundIconButton
                                    icon={ArrowLeft}
                                    label={LL.shell.back()}
                                    onPress={props.onCloseSelector}
                                />
                                <Text style={STYLES.selectorTitle}>{LL.preEncounter.manual()}</Text>
                            </View>
                            <SearchField
                                placeholder={LL.patientList.search()}
                                value={props.query}
                                onChangeText={props.onQueryChange}
                            />
                            {patients.length === 0 ? (
                                <Text style={STYLES.muted}>{LL.patientList.empty()}</Text>
                            ) : (
                                <GroupedList>
                                    {patients.map((patient) => (
                                        <PatientRow
                                            key={patient.id}
                                            patient={patient}
                                            onPress={props.onSelectPatient}
                                        />
                                    ))}
                                </GroupedList>
                            )}
                        </View>
                    ) : (
                        <>
                            {props.hasPatients ? (
                                <View style={STYLES.who}>
                                    <Text style={STYLES.label}>{LL.preEncounter.who()}</Text>
                                    <SegmentedControl
                                        label={LL.preEncounter.who()}
                                        options={[LL.preEncounter.auto(), LL.preEncounter.manual()]}
                                        selectedIndex={props.isManual ? 1 : 0}
                                        onChange={(index) => props.onModeChange?.(index === 1)}
                                    />
                                </View>
                            ) : null}
                            {props.isManual && props.patient ? (
                                <View style={STYLES.recap}>
                                    <View style={STYLES.patientRow}>
                                        <Text
                                            style={[STYLES.avatar, SubjectColor.of(props.patient.name).getAvatarStyle()]}
                                        >
                                            {props.patient.getInitial()}
                                        </Text>
                                        <View style={STYLES.flex}>
                                            <Text style={STYLES.patientName}>{props.patient.name}</Text>
                                            <Text style={STYLES.caption}>{props.patient.lastSeen}</Text>
                                        </View>
                                        <Text
                                            style={STYLES.link}
                                            onPress={props.onChangePatient}
                                            accessibilityRole="button"
                                        >
                                            {LL.preEncounter.change()}
                                        </Text>
                                    </View>
                                    {props.lastSummary ? (
                                        <>
                                            <View style={STYLES.divider} />
                                            <Text style={STYLES.summary} numberOfLines={3}>
                                                <Text style={STYLES.strong}>{LL.preEncounter.lastTime()} </Text>
                                                {props.lastSummary}
                                            </Text>
                                        </>
                                    ) : null}
                                </View>
                            ) : (
                                <Text style={STYLES.muted}>{LL.preEncounter.autoHint()}</Text>
                            )}
                            {props.checks.length === 0 ? null : (
                                <View style={STYLES.checks}>
                                    {props.checks.map((check) => (
                                        <Tag
                                            key={check}
                                            label={check}
                                            tone={Tone.Accent}
                                            icon={Check}
                                            size={TagSize.Large}
                                        />
                                    ))}
                                </View>
                            )}
                            {props.onDoNotDisturbChange === undefined ? null : (
                                <SwitchRow
                                    title={LL.preEncounter.doNotDisturb()}
                                    detail={LL.preEncounter.doNotDisturbDetail()}
                                    isOn={props.isDoNotDisturb ?? false}
                                    onChange={props.onDoNotDisturbChange}
                                />
                            )}
                            <PillButton
                                label={LL.preEncounter.start()}
                                onPress={props.onStart}
                                height={60}
                                leading={<View style={STYLES.recordDot} />}
                            />
                            <Text style={[STYLES.muted, STYLES.centered]}>{LL.preEncounter.footnote()}</Text>
                        </>
                    )}
                </ScrollView>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    avatar: {
        width: 36,
        height: 36,
        borderRadius: 18,
        overflow: 'hidden',
        fontWeight: '700',
        textAlign: 'center',
        lineHeight: 36,
    },
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: PaperInk.SCRIM },
    caption: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    centered: { textAlign: 'center' },
    checks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    content: { gap: 16, paddingHorizontal: 20, paddingTop: 10 },
    divider: { height: 1, marginTop: 12, backgroundColor: PaperInk.LINE },
    flex: { flex: 1, gap: 1 },
    grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: PaperInk.LINE_STRONG },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    label: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    link: { fontSize: 14, fontWeight: '600', color: PaperInk.ACCENT },
    muted: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    patientName: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    patientRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    recap: {
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.PAPER,
    },
    recordDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: PaperInk.RECORD },
    selector: { gap: 12 },
    selectorHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    selectorTitle: { fontSize: 20, fontWeight: '700', color: PaperInk.TEXT },
    sheet: {
        maxHeight: '92%',
        borderTopLeftRadius: Metric.RADIUS_SHEET,
        borderTopRightRadius: Metric.RADIUS_SHEET,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    strong: { fontWeight: '600', color: PaperInk.TEXT },
    summary: { marginTop: 8, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_READING },
    title: { fontSize: 26 },
    who: { gap: 8 },
});
