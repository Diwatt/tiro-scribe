import type React from 'react';
import { StyleSheet } from 'react-native';
import { PatientPreview } from '@/Components';
import { GroupedList, LargeTitle, ScreenFrame, SearchField, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';

interface Props {
    patients: readonly PatientPreviewView[];
    query?: string;
    onQueryChange?: (query: string) => void;
    onSort?: () => void;
    onOpenPatient?: (id: string) => void;
}

/** Patients tab: pseudonyms recognised by voice, sorted by last encounter, with encounter metadata. */
export function PatientListLayout({ patients, query, onQueryChange, onSort, onOpenPatient }: Props): React.JSX.Element {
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
                                                <PatientPreview
                            key={patient.id}
                            patientId={patient.id}
                            patientInitial={patient.patientInitial}
                            name={patient.name}
                            lastSeen={patient.lastSeen}
                            meta={patient.meta}
                            statusLabel={patient.hasStatus() ? patient.statusLabel : null}
                            statusTone={patient.status === PatientStatus.NewVoice ? Tone.Ochre : Tone.Accent}
                            onPress={onOpenPatient}
                        />
                    ))}
                </GroupedList>
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
});
