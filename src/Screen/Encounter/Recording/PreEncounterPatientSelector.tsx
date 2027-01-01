import { ArrowLeft } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { GroupedList, PatientPreview, RoundIconButton, SearchField, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';

interface Props {
    patients: readonly PatientPreviewView[];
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
                                                <PatientPreview
                            key={patient.id}
                            patientId={patient.id}
                            patientInitial={patient.patientInitial}
                            name={patient.name}
                            lastSeen={patient.lastSeen}
                            meta={patient.meta}
                            statusLabel={patient.hasStatus() ? patient.statusLabel : null}
                            statusTone={patient.status === PatientStatus.NewVoice ? Tone.Ochre : Tone.Accent}
                            onPress={props.onSelectPatient}
                        />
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
