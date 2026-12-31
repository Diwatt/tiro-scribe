import type React from 'react';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { RecentEncounterRow } from './RecentEncounterRow';

interface Props {
    encounters: readonly EncounterPreviewView[];
    onOpenEncounter: (id: string) => void;
}

/** A card of encounter rows, one hairline between neighbours. */
export function EncounterRowList({ encounters, onOpenEncounter }: Props): React.JSX.Element {
    return (
        <View style={STYLES.card}>
            {encounters.map((encounter, index) => (
                <Fragment key={encounter.id}>
                    {index > 0 ? <View style={STYLES.separator} /> : null}
                    <RecentEncounterRow encounter={encounter} onPress={() => onOpenEncounter(encounter.id)} />
                </Fragment>
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        borderRadius: 26,
        overflow: 'hidden',
        backgroundColor: PaperInk.CARD,
        shadowColor: PaperInk.INK,
        shadowOpacity: 0.05,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 1 },
        elevation: 1,
    },
    separator: { height: 1, marginLeft: Metric.GUTTER, backgroundColor: PaperInk.LINE },
});
