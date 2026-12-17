import { observer } from '@legendapp/state/react';
import { Check } from 'lucide-react-native';
import type React from 'react';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, GroupedList, ListRow, Panel, PillButton, Text } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { StepRunState } from '../State/StepRunState';
import { EncounterExportCard } from './EncounterExportCard';

/** Pipeline tab: pick an encounter, run its steps one at a time, read each outcome in place. */
export const StepRunTab = observer(function StepRunTab(): React.JSX.Element {
    const stepRun = Container.get(StepRunState);
    const state = stepRun.state$.get();
    const isPipelineHalted: boolean = state.isPipelineHalted;

    useEffect(() => {
        stepRun.load().catch(() => undefined);
    }, [stepRun]);

    return (
        <View style={STYLES.tab}>
            <Panel>
                <Text style={TypeScale.HEADLINE}>Encounter</Text>
                <GroupedList>
                    {state.encounters.map((option) => (
                        <ListRow
                            key={option.uuid}
                            title={option.label}
                            detail={option.status}
                            trailing={
                                option.uuid === state.selectedEncounterUuid ? (
                                    <Check size={20} color={PaperInk.PROGRESS} strokeWidth={2.8} />
                                ) : (
                                    <></>
                                )
                            }
                            onPress={() => {
                                stepRun.selectEncounter(option.uuid).catch(() => undefined);
                            }}
                        />
                    ))}
                </GroupedList>
                {state.encounters.length === 0 && <Text style={STYLES.detail}>No encounter on this device.</Text>}
                <View style={STYLES.actionsRow}>
                    <PillButton
                        label="Refresh"
                        kind={ButtonKind.Outline}
                        onPress={() => {
                            stepRun.load().catch(() => undefined);
                        }}
                        isDisabled={state.isRunning}
                        isCompact
                    />
                    {isPipelineHalted ? (
                        <PillButton
                            label="Resume pipeline"
                            kind={ButtonKind.Outline}
                            onPress={() => stepRun.resumePipeline()}
                            isDisabled={state.isRunning}
                            isCompact
                        />
                    ) : null}
                </View>
            </Panel>
            <Panel>
                <Text style={TypeScale.HEADLINE}>Steps</Text>
                {state.rows.map((row) => (
                    <View key={row.stepKey} style={STYLES.stepRow}>
                        <View style={STYLES.stepHeader}>
                            <Text style={STYLES.stepTitle}>
                                {row.stepKey} · {row.status ?? 'not queued'}
                            </Text>
                            <PillButton
                                label="Run"
                                kind={ButtonKind.Outline}
                                onPress={() => {
                                    stepRun.runStep(row.stepKey).catch(() => undefined);
                                }}
                                isDisabled={
                                    state.isRunning ||
                                    state.selectedEncounterUuid === null ||
                                    row.status === 'completed' ||
                                    row.isRunning
                                }
                                isLoading={row.isRunning}
                                isCompact
                            />
                        </View>
                        {row.summary != null && <Text style={STYLES.detail}>{row.summary}</Text>}
                        {row.error != null && <Text style={STYLES.error}>{row.error}</Text>}
                    </View>
                ))}
            </Panel>
            <EncounterExportCard selectedEncounterUuid={state.selectedEncounterUuid} />
        </View>
    );
});

const STYLES = StyleSheet.create({
    actionsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    detail: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.TEXT_SOFT,
    },
    error: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.DANGER,
    },
    stepHeader: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
        justifyContent: 'space-between',
    },
    stepRow: {
        gap: 4,
    },
    stepTitle: {
        ...TypeScale.BODY,
        flex: 1,
    },
    tab: {
        gap: 20,
    },
});
