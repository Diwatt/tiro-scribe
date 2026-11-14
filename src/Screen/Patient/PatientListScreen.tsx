import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GroupedList, LargeTitle, ListRow, ScreenFrame, SearchField, SectionLabel, Tag } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { PatientSummary } from '@/Screen/Display';
import { PatientStatus } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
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
            <SectionLabel label={LL.patientList.byLast()} actionLabel={LL.patientList.sort()} onAction={onSort} />
            {patients.length === 0 ? (
                <Text style={STYLES.empty}>{LL.patientList.empty()}</Text>
            ) : (
                <GroupedList>
                    {patients.map((patient) => (
                        <ListRow
                            key={patient.id}
                            title={patient.name}
                            value={patient.lastSeen}
                            isTitleStrong
                            leading={<Text style={STYLES.avatar}>{patient.getInitial()}</Text>}
                            trailing={
                                <View style={STYLES.meta}>
                                    {patient.hasStatus() ? (
                                        <Tag
                                            label={patient.statusLabel}
                                            tone={patient.status === PatientStatus.NewVoice ? Tone.Ochre : Tone.Accent}
                                        />
                                    ) : null}
                                </View>
                            }
                            detail={patient.meta}
                            onPress={() => onOpenPatient?.(patient.id)}
                        />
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
        backgroundColor: PaperInk.CHIP,
        color: PaperInk.INK,
        fontSize: 16,
        fontWeight: '700',
        textAlign: 'center',
        lineHeight: 42,
    },
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    meta: { alignItems: 'flex-end' },
});
