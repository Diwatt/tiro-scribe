import { X } from 'lucide-react-native';
import type React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GroupedList, PatientPreview, RoundIconButton, SearchField, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';

interface Props {
    query?: string;
    patients: readonly PatientPreviewView[];
    onClose?: () => void;
    onQueryChange?: (query: string) => void;
    onSelectPatient?: (patientId: string) => void;
}

/** Sheet over the confirmed patients: search field and the patient rows. */
export function PatientSelector({
    query,
    patients,
    onClose,
    onQueryChange,
    onSelectPatient,
}: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.overlay}>
            <Pressable
                style={StyleSheet.absoluteFill}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={LL.shell.close()}
            />
            <View style={STYLES.sheet}>
                <ScrollView contentContainerStyle={STYLES.sheetContent} showsVerticalScrollIndicator={false}>
                    <View style={STYLES.grabber} />
                    <View style={STYLES.sheetHeader}>
                        <Text style={STYLES.sheetTitle} accessibilityRole="header">
                            {LL.patientIdentification.selectorTitle()}
                        </Text>
                        <RoundIconButton icon={X} label={LL.shell.close()} onPress={onClose} />
                    </View>
                    <SearchField
                        placeholder={LL.patientIdentification.searchPlaceholder()}
                        value={query}
                        onChangeText={onQueryChange}
                    />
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
                                    onPress={onSelectPatient}
                                />
                            ))}
                        </GroupedList>
                    )}
                </ScrollView>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: PaperInk.LINE_BUTTON },
    overlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        justifyContent: 'flex-end',
        backgroundColor: PaperInk.SCRIM,
    },
    sheet: {
        maxHeight: '92%',
        borderTopLeftRadius: Metric.RADIUS_SHEET,
        borderTopRightRadius: Metric.RADIUS_SHEET,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    sheetContent: { gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    sheetTitle: { color: PaperInk.TEXT, fontSize: 20, fontWeight: '700' },
});
