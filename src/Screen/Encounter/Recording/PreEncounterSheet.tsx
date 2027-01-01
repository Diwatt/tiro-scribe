import { X } from 'lucide-react-native';
import type React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RoundIconButton, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import type { PatientSelectorView } from '@/ViewModel/Encounter/Recording/Value/PatientSelectorView';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PreEncounterPatientSelector } from './PreEncounterPatientSelector';
import { PreEncounterStartForm } from './PreEncounterStartForm';

interface Props {
    isManual: boolean;
    hasPatients: boolean;
    patient?: PatientPreviewView;
    lastSummary?: string;
    checks: readonly string[];
    selector: PatientSelectorView;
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
                    {props.selector.isOpen ? (
                        <PreEncounterPatientSelector
                            patients={props.selector.patients}
                            query={props.selector.query}
                            onQueryChange={props.onQueryChange}
                            onSelectPatient={props.onSelectPatient}
                            onClose={props.onCloseSelector}
                        />
                    ) : (
                        <PreEncounterStartForm
                            isManual={props.isManual}
                            hasPatients={props.hasPatients}
                            patient={props.patient}
                            lastSummary={props.lastSummary}
                            checks={props.checks}
                            isDoNotDisturb={props.isDoNotDisturb}
                            onModeChange={props.onModeChange}
                            onChangePatient={props.onChangePatient}
                            onDoNotDisturbChange={props.onDoNotDisturbChange}
                            onStart={props.onStart}
                        />
                    )}
                </ScrollView>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: PaperInk.SCRIM },
    content: { gap: 16, paddingHorizontal: 20, paddingTop: 10 },
    grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: PaperInk.LINE_BUTTON },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sheet: {
        maxHeight: '92%',
        borderTopLeftRadius: Metric.RADIUS_SHEET,
        borderTopRightRadius: Metric.RADIUS_SHEET,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    title: { fontSize: 26 },
});
