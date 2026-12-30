import { ArrowLeft } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { GroupedList, PatientRow, RoundIconButton, SearchField, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { PatientSummary } from '@/ViewModel/Patient/Value/PatientSummary';

interface Props {
    patients: readonly PatientSummary[];
    query?: string;
    onQueryChange?: (query: string) => void;
    onSelectPatient?: (patientId: string) => void;
    onClose?: () => void;
}

/** In-place subject picker: back header, search field and the filtered list. */
export function PreEncounterPatientSelector(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.selector}>
            <View style={STYLES.selectorHeader}>
                <RoundIconButton icon={ArrowLeft} label={LL.shell.back()} onPress={props.onClose} />
                <Text style={STYLES.selectorTitle}>{LL.preEncounter.manual()}</Text>
            </View>
            <SearchField
                placeholder={LL.patientList.search()}
                value={props.query}
                onChangeText={props.onQueryChange}
            />
            {props.patients.length === 0 ? (
                <Text style={STYLES.muted}>{LL.patientList.empty()}</Text>
            ) : (
                <GroupedList>
                    {props.patients.map((patient) => (
                        <PatientRow key={patient.id} patient={patient} onPress={props.onSelectPatient} />
                    ))}
                </GroupedList>
            )}
        </View>
    );
}

const STYLES = StyleSheet.create({
    muted: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    selector: { gap: 12 },
    selectorHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    selectorTitle: { fontSize: 20, fontWeight: '700', color: PaperInk.TEXT },
});
