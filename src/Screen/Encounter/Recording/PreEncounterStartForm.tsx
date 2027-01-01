import { Check } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { PillButton, SegmentedControl, SwitchRow, Tag, TagSize, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PreEncounterPatientRecap } from './PreEncounterPatientRecap';

interface Props {
    isManual: boolean;
    hasPatients: boolean;
    patient?: PatientPreviewView;
    lastSummary?: string;
    checks: readonly string[];
    isDoNotDisturb?: boolean;
    onModeChange?: (isManual: boolean) => void;
    onChangePatient?: () => void;
    onDoNotDisturbChange?: (isOn: boolean) => void;
    onStart?: () => void;
}

/** Sheet body outside the selector: subject mode, recap or hint, checks, do-not-disturb and start. */
export function PreEncounterStartForm(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <>
            {props.hasPatients ? (
                <View style={STYLES.who}>
                    <Text style={STYLES.label}>{LL.preEncounter.who()}</Text>
                    <SegmentedControl
                        label={LL.preEncounter.who()}
                        options={[LL.preEncounter.auto(), LL.preEncounter.manual()]}
                        selectedIndex={props.isManual ? 1 : 0}
                        onChange={(index) => props.onModeChange?.(index === 1)}
                    />
                </View>
            ) : null}
            {props.isManual && props.patient ? (
                <PreEncounterPatientRecap
                    patient={props.patient}
                    lastSummary={props.lastSummary}
                    onChangePatient={props.onChangePatient}
                />
            ) : (
                <Text style={STYLES.muted}>{LL.preEncounter.autoHint()}</Text>
            )}
            {props.checks.length === 0 ? null : (
                <View style={STYLES.checks}>
                    {props.checks.map((check) => (
                        <Tag key={check} label={check} tone={Tone.Accent} icon={Check} size={TagSize.Large} />
                    ))}
                </View>
            )}
            {props.onDoNotDisturbChange === undefined ? null : (
                <SwitchRow
                    title={LL.preEncounter.doNotDisturb()}
                    detail={LL.preEncounter.doNotDisturbDetail()}
                    isOn={props.isDoNotDisturb ?? false}
                    onChange={props.onDoNotDisturbChange}
                />
            )}
            <PillButton
                label={LL.preEncounter.start()}
                onPress={props.onStart}
                height={60}
                leading={<View style={STYLES.recordDot} />}
            />
            <Text style={[STYLES.muted, STYLES.centered]}>{LL.preEncounter.footnote()}</Text>
        </>
    );
}

const STYLES = StyleSheet.create({
    centered: { textAlign: 'center' },
    checks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    label: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    muted: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    recordDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: PaperInk.RECORD },
    who: { gap: 8 },
});
