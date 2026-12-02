import { Check, X } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PillButton, RoundIconButton, SegmentedControl, SwitchRow, Tag, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { PatientSummary } from '@/Screen/Display';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectColor } from '@/theme/SubjectColor';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    isManual: boolean;
    patient?: PatientSummary;
    lastSummary?: string;
    checks: ReadonlyArray<string>;
    isDoNotDisturb: boolean;
    onModeChange?: (isManual: boolean) => void;
    onChangePatient?: () => void;
    onDoNotDisturbChange?: (isOn: boolean) => void;
    onStart?: () => void;
    onClose?: () => void;
}

/** Bottom sheet before recording: patient (auto or chosen, with last-encounter recap), checks, start. */
export function PreEncounterSheet(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const insets = useSafeAreaInsets();

    return (
        <View style={STYLES.backdrop}>
            <View style={[STYLES.sheet, { paddingBottom: insets.bottom + 20 }]}>
                <View style={STYLES.grabber} />
                <View style={STYLES.header}>
                    <Text style={[TypeScale.TITLE, STYLES.title]}>{LL.preEncounter.title()}</Text>
                    <RoundIconButton icon={X} label={LL.shell.close()} onPress={props.onClose} />
                </View>
                <View style={STYLES.who}>
                    <Text style={STYLES.label}>{LL.preEncounter.who()}</Text>
                    <SegmentedControl
                        label={LL.preEncounter.who()}
                        options={[LL.preEncounter.auto(), LL.preEncounter.manual()]}
                        selectedIndex={props.isManual ? 1 : 0}
                        onChange={(index) => props.onModeChange?.(index === 1)}
                    />
                    {props.isManual && props.patient ? (
                        <View style={STYLES.recap}>
                            <View style={STYLES.patientRow}>
                                <Text style={[STYLES.avatar, SubjectColor.of(props.patient.name).getAvatarStyle()]}>
                                    {props.patient.getInitial()}
                                </Text>
                                <View style={STYLES.flex}>
                                    <Text style={STYLES.patientName}>{props.patient.name}</Text>
                                    <Text style={STYLES.caption}>{props.patient.lastSeen}</Text>
                                </View>
                                <Text style={STYLES.link} onPress={props.onChangePatient} accessibilityRole="button">
                                    {LL.preEncounter.change()}
                                </Text>
                            </View>
                            {props.lastSummary ? (
                                <Text style={STYLES.summary}>
                                    <Text style={STYLES.strong}>{LL.preEncounter.lastTime()} </Text>
                                    {props.lastSummary}
                                </Text>
                            ) : null}
                        </View>
                    ) : (
                        <Text style={STYLES.muted}>{LL.preEncounter.autoHint()}</Text>
                    )}
                </View>
                <View style={STYLES.checks}>
                    {props.checks.map((check) => (
                        <Tag key={check} label={check} tone={Tone.Accent} icon={Check} />
                    ))}
                </View>
                <SwitchRow
                    title={LL.preEncounter.doNotDisturb()}
                    detail={LL.preEncounter.doNotDisturbDetail()}
                    isOn={props.isDoNotDisturb}
                    onChange={props.onDoNotDisturbChange}
                />
                <PillButton label={LL.preEncounter.start()} onPress={props.onStart} height={60} />
                <Text style={[STYLES.muted, STYLES.centered]}>{LL.preEncounter.footnote()}</Text>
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
    flex: { flex: 1, gap: 1 },
    grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: PaperInk.LINE_STRONG },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    label: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    link: { fontSize: 14, fontWeight: '600', color: PaperInk.ACCENT },
    muted: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    recap: {
        gap: 8,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.PAPER,
    },
    sheet: {
        gap: 16,
        paddingHorizontal: 20,
        paddingTop: 10,
        borderTopLeftRadius: Metric.RADIUS_SHEET,
        borderTopRightRadius: Metric.RADIUS_SHEET,
        backgroundColor: PaperInk.CARD,
    },
    strong: { fontWeight: '600', color: PaperInk.TEXT },
    patientName: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    patientRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    summary: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_READING },
    title: { fontSize: 26 },
    who: { gap: 8 },
});
