import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GroupedList, LargeTitle, ScreenFrame, SearchField, SectionLabel, Tag, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { PatientSummary } from '@/Screen/Display';
import { PatientStatus } from '@/Screen/Display';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectColor } from '@/theme/SubjectColor';
import { Tone } from '@/theme/Tone';

interface Props {
    patients: ReadonlyArray<PatientSummary>;
    query?: string;
    onQueryChange?: (query: string) => void;
    onSort?: () => void;
    onOpenPatient?: (id: string) => void;
}

/** Patients tab: pseudonyms recognised by voice, sorted by last encounter, with encounter metadata. */
export function PatientListScreen({ patients, query, onQueryChange, onSort, onOpenPatient }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame hasTabBar>
            <LargeTitle title={LL.patientList.title()} subtitle={LL.patientList.subtitle()} />
            <SearchField placeholder={LL.patientList.search()} value={query} onChangeText={onQueryChange} />
            {onSort === undefined ? (
                <SectionLabel label={LL.patientList.byLast()} />
            ) : (
                <SectionLabel label={LL.patientList.byLast()} actionLabel={LL.patientList.sort()} onAction={onSort} />
            )}
            {patients.length === 0 ? (
                <Text style={STYLES.empty}>{LL.patientList.empty()}</Text>
            ) : (
                <GroupedList>
                    {patients.map((patient) => (
                        <Pressable
                            key={patient.id}
                            onPress={() => onOpenPatient?.(patient.id)}
                            accessibilityRole="button"
                            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
                        >
                            <Text style={[STYLES.avatar, SubjectColor.of(patient.name).getAvatarStyle()]}>
                                {patient.getInitial()}
                            </Text>
                            <View style={STYLES.texts}>
                                <View style={STYLES.head}>
                                    <Text style={STYLES.name} numberOfLines={1}>
                                        {patient.name}
                                    </Text>
                                    <Text style={STYLES.muted}>{patient.lastSeen}</Text>
                                </View>
                                <Text style={STYLES.muted}>{patient.meta}</Text>
                                {patient.hasStatus() ? (
                                    <View style={STYLES.status}>
                                        <Tag
                                            label={patient.statusLabel}
                                            tone={patient.status === PatientStatus.NewVoice ? Tone.Ochre : Tone.Accent}
                                        />
                                    </View>
                                ) : null}
                            </View>
                        </Pressable>
                    ))}
                </GroupedList>
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    avatar: {
        width: 42,
        height: 42,
        borderRadius: 21,
        overflow: 'hidden',
        fontSize: 16,
        fontWeight: '700',
        textAlign: 'center',
        lineHeight: 42,
    },
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
    muted: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    name: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: Metric.GUTTER, paddingVertical: 12 },
    status: { marginTop: 2 },
    texts: { flex: 1, minWidth: 0, gap: 3 },
});
