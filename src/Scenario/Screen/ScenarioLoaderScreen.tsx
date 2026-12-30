import { useKeepAwake } from 'expo-keep-awake';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, GroupedList, NavigationBar, Panel, PillButton, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import type { ScenarioLoaderView } from '@/ViewModel/Scenario/Value/ScenarioLoaderView';
import { ScenarioGuestRow } from './ScenarioGuestRow';
import { ScenarioProgressCard } from './ScenarioProgressCard';
import { ScenarioTherapistRow } from './ScenarioTherapistRow';

interface Props {
    view: ScenarioLoaderView;
    onReload?: () => void;
    onIngestGuest?: (guestId: string) => void;
    onIngestAll?: () => void;
    onTogglePause?: () => void;
    onEnrollTherapist?: () => void;
    onResetData?: () => void;
    onBack?: () => void;
}

/**
 * Scenario pack loader screen - only reachable in scenario builds
 * (EXPO_PUBLIC_SCENARIO_MODE=1): the pushed pack's guests, the practitioner
 * enrollment line, the live pipeline progress and the pause control.
 */
export function ScenarioLoaderScreen(props: Props): React.JSX.Element {
    useKeepAwake('scenario-loader');
    const { LL } = useLocalization();
    const view = props.view;

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.shell.back()} onBack={props.onBack} />
            <View style={STYLES.heading}>
                <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                    {view.title}
                </Text>
                <Text style={TypeScale.CAPTION}>{view.subtitle}</Text>
            </View>
            {view.missingPackTitle === null || view.missingPackBody === null ? null : (
                <Panel isTonal style={STYLES.panel}>
                    <Text style={STYLES.panelTitle}>{view.missingPackTitle}</Text>
                    <Text style={STYLES.panelBody}>{view.missingPackBody}</Text>
                    <Text style={STYLES.command}>{view.installCommand}</Text>
                    <PillButton label={view.reloadLabel} kind={ButtonKind.Outline} isCompact onPress={props.onReload} />
                </Panel>
            )}
            {view.therapist === null ? null : (
                <ScenarioTherapistRow
                    reading={view.therapist}
                    isDisabled={view.isRunning}
                    onEnroll={props.onEnrollTherapist}
                />
            )}
            {view.failureLabel === null ? null : <Text style={STYLES.failure}>{view.failureLabel}</Text>}
            {view.progress === null ? null : <ScenarioProgressCard reading={view.progress} />}
            {view.noticeLabel === null ? null : <Text style={STYLES.notice}>{view.noticeLabel}</Text>}
            {view.pauseActionLabel === null ? null : (
                <PillButton label={view.pauseActionLabel} kind={ButtonKind.Outline} onPress={props.onTogglePause} />
            )}
            <GroupedList>
                {view.guests.map((guest) => (
                    <ScenarioGuestRow
                        key={guest.id}
                        guest={guest}
                        isDisabled={view.isRunning}
                        onIngest={props.onIngestGuest}
                    />
                ))}
            </GroupedList>
            {view.ingestAllLabel === null ? null : (
                <PillButton label={view.ingestAllLabel} isDisabled={view.isRunning} onPress={props.onIngestAll} />
            )}
            <PillButton
                label={view.resetLabel}
                kind={ButtonKind.Outline}
                isDisabled={view.isRunning}
                onPress={props.onResetData}
            />
            <Text style={STYLES.note}>{view.note}</Text>
            {view.missingPackTitle === null ? <Text style={STYLES.command}>{view.installCommand}</Text> : null}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    command: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED },
    failure: { fontSize: 13, lineHeight: 19, color: PaperInk.DANGER_INK, paddingHorizontal: 4 },
    heading: { gap: 4, paddingHorizontal: 4 },
    note: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_SOFT, paddingHorizontal: 4 },
    notice: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT, paddingHorizontal: 4 },
    panel: { borderRadius: 18, gap: 8 },
    panelBody: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED },
    panelTitle: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
    title: { fontWeight: '800' },
});
