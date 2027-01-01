import { AudioLines, ChevronRight, MoreHorizontal, Pencil, Search, Sparkles, UserPen } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
    ButtonKind,
    Disclosure,
    GroupedList,
    NavigationBar,
    Panel,
    PillButton,
    RoundIconButton,
    ScreenFrame,
    SectionLabel,
    Text,
} from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { PatientColor } from '@/theme/PatientColor';
import { TypeScale } from '@/theme/TypeScale';
import type { PastEncounterView } from '@/ViewModel/Patient/Sheet/Value/PastEncounterView';
import type { Fact } from '@/ViewModel/Patient/Value/Fact';
import { FactGrid } from './FactGrid';

interface Props {
    name: string;
    patientInitial: string;
    patientKey: string;
    recognisedLabel: string;
    facts: readonly Fact[];
    lastAgo: string;
    lastTitle: string;
    lastSummary?: string;
    lastNote?: string;
    previous: readonly PastEncounterView[];
    onBack?: () => void;
    onMore?: () => void;
    onOpenLast?: () => void;
    onOpenEncounter?: (id: string) => void;
    onOpenVoiceHistory?: () => void;
    onOpenPatientSearch?: () => void;
    onName?: () => void;
}

/** Patient sheet: metadata, the last encounter put forward (summary, note), then earlier encounters. */
export function PatientSheetScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar
                backLabel={LL.patientList.title()}
                onBack={props.onBack}
                trailing={
                    props.onMore === undefined ? null : (
                        <RoundIconButton icon={MoreHorizontal} label={LL.shell.more()} onPress={props.onMore} />
                    )
                }
            />
            <View style={STYLES.identity}>
                <Text style={[STYLES.avatar, PatientColor.of(props.patientKey).getAvatarStyle()]}>
                    {props.patientInitial}
                </Text>
                <View style={STYLES.flex}>
                    <Text style={TypeScale.TITLE} accessibilityRole="header">
                        {props.name}
                    </Text>
                    <Text style={STYLES.recognised}>{props.recognisedLabel}</Text>
                </View>
            </View>
            <FactGrid facts={props.facts} />
            {props.onOpenPatientSearch === undefined &&
            props.onOpenVoiceHistory === undefined &&
            props.onName === undefined ? null : (
                <GroupedList>
                    {props.onOpenPatientSearch === undefined ? null : (
                        <Pressable
                            onPress={props.onOpenPatientSearch}
                            accessibilityRole="button"
                            style={({ pressed }) => [STYLES.row, STYLES.action, pressed && STYLES.pressed]}
                        >
                            <Search size={19} color={PaperInk.INK} strokeWidth={2.2} />
                            <View style={STYLES.rowTexts}>
                                <Text style={STYLES.voiceTitle}>{LL.patientSearch.open()}</Text>
                                <Text style={STYLES.rowMuted}>{LL.patientSearch.openHint()}</Text>
                            </View>
                            <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
                        </Pressable>
                    )}
                    {props.onOpenVoiceHistory === undefined ? null : (
                        <Pressable
                            onPress={props.onOpenVoiceHistory}
                            accessibilityRole="button"
                            style={({ pressed }) => [STYLES.row, STYLES.action, pressed && STYLES.pressed]}
                        >
                            <AudioLines size={19} color={PaperInk.INK} strokeWidth={2.2} />
                            <View style={STYLES.rowTexts}>
                                <Text style={STYLES.voiceTitle}>{LL.voiceHistory.open()}</Text>
                                <Text style={STYLES.rowMuted}>{LL.voiceHistory.openHint()}</Text>
                            </View>
                            <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
                        </Pressable>
                    )}
                    {props.onName === undefined ? null : (
                        <Pressable
                            onPress={props.onName}
                            accessibilityRole="button"
                            style={({ pressed }) => [STYLES.row, STYLES.action, pressed && STYLES.pressed]}
                        >
                            <UserPen size={19} color={PaperInk.INK} strokeWidth={2.2} />
                            <View style={STYLES.rowTexts}>
                                <Text style={STYLES.voiceTitle}>{LL.patientSheet.namePatient()}</Text>
                                <Text style={STYLES.rowMuted}>{LL.patientSheet.namePatientHint()}</Text>
                            </View>
                            <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
                        </Pressable>
                    )}
                </GroupedList>
            )}
            <Panel isTonal style={STYLES.last}>
                <View style={STYLES.lastHead}>
                    <Text style={STYLES.lastLabel}>{LL.patientSheet.last()}</Text>
                    <Text style={STYLES.lastAgo}>{props.lastAgo}</Text>
                </View>
                <Text style={STYLES.lastTitle}>{props.lastTitle}</Text>
                {props.lastSummary ? (
                    <View style={STYLES.divider}>
                        <Disclosure
                            title={LL.encounter.summary()}
                            body={props.lastSummary}
                            icon={Sparkles}
                            isInitiallyOpen
                        />
                    </View>
                ) : null}
                {props.lastNote ? (
                    <View style={STYLES.note}>
                        <View style={STYLES.noteIcon}>
                            <Pencil size={15} color={PaperInk.OCHRE_INK} strokeWidth={2.2} />
                        </View>
                        <Text style={STYLES.noteText}>{LL.patientSheet.yourNote({ note: props.lastNote })}</Text>
                    </View>
                ) : null}
                <PillButton
                    label={LL.patientSheet.open()}
                    kind={ButtonKind.Primary}
                    height={44}
                    onPress={props.onOpenLast}
                />
            </Panel>
            {props.previous.length === 0 ? null : (
                <>
                    <SectionLabel label={LL.patientSheet.previous()} detail={String(props.previous.length)} />
                    <GroupedList>
                        {props.previous.map((encounter) => (
                            <Pressable
                                key={encounter.id}
                                onPress={() => props.onOpenEncounter?.(encounter.id)}
                                accessibilityRole="button"
                                style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
                            >
                                <View style={STYLES.rowTexts}>
                                    <View style={STYLES.rowHead}>
                                        <Text style={STYLES.rowDate}>{encounter.date}</Text>
                                        <Text style={STYLES.rowMuted}>{encounter.meta}</Text>
                                    </View>
                                    <Text style={STYLES.rowMuted} numberOfLines={1}>
                                        {encounter.excerpt}
                                    </Text>
                                </View>
                                {encounter.hasNote ? (
                                    <Pencil size={15} color={PaperInk.OCHRE_INK} strokeWidth={2.2} />
                                ) : null}
                            </Pressable>
                        ))}
                    </GroupedList>
                </>
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    action: { minHeight: 54 },
    avatar: {
        width: 52,
        height: 52,
        borderRadius: 26,
        overflow: 'hidden',
        fontSize: 17,
        fontWeight: '700',
        textAlign: 'center',
        lineHeight: 52,
    },
    divider: { borderTopWidth: 1, borderTopColor: PaperInk.LINE_STRONG, paddingTop: 10 },
    flex: { flex: 1, gap: 2 },
    identity: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4 },
    last: { borderRadius: 22 },
    lastAgo: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    lastHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    lastLabel: {
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.6,
        textTransform: 'uppercase',
        color: PaperInk.TEXT_MUTED,
    },
    lastTitle: { fontSize: 19, fontWeight: '700', color: PaperInk.TEXT },
    note: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 14,
        backgroundColor: PaperInk.PAPER,
    },
    noteIcon: { marginTop: 2 },
    noteText: { flex: 1, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_READING },
    pressed: { backgroundColor: PaperInk.PAPER },
    recognised: { fontSize: 14, color: PaperInk.TEXT_MUTED },
    row: {
        minHeight: 58,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 8,
    },
    rowDate: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    rowHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
    rowMuted: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    rowTexts: { flex: 1, minWidth: 0, gap: 2 },
    voiceTitle: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
