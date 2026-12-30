import type React from 'react';
import { StyleSheet } from 'react-native';
import { PatientRow } from '@/Components';
import { GroupedList, LargeTitle, ScreenFrame, SearchField, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { PatientSummary } from '@/ViewModel/Patient/Value/PatientSummary';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    patients: readonly PatientSummary[];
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
                        <PatientRow key={patient.id} patient={patient} onPress={onOpenPatient} />
                    ))}
                </GroupedList>
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
});
