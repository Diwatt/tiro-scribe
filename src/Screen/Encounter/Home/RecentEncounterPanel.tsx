import type React from 'react';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { EncounterPreview } from '@/Screen/Display';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { FirstEncounterGuide } from '../Recording/FirstEncounterGuide';
import { RecentEncounterRow } from './RecentEncounterRow';

interface Props {
    recent: readonly EncounterPreview[];
    hasQueue: boolean;
    onOpenEncounter?: (id: string) => void;
}

/** The recent encounters, or the first-encounter guide when the list is empty. */
export function RecentEncounterPanel({ recent, hasQueue, onOpenEncounter }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();

    if (recent.length === 0) {
        return hasQueue ? null : <FirstEncounterGuide />;
    }

    return (
        <View style={STYLES.section}>
            <Text style={[STYLES.title, STYLES.padded]} accessibilityRole="header">
                {LL.homeScreen.recent()}
            </Text>
            <View style={STYLES.card}>
                {recent.map((encounter, index) => (
                    <Fragment key={encounter.id}>
                        {index > 0 ? <View style={STYLES.separator} /> : null}
                        <RecentEncounterRow encounter={encounter} onPress={() => onOpenEncounter?.(encounter.id)} />
                    </Fragment>
                ))}
            </View>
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
    padded: { paddingHorizontal: 4 },
    section: { gap: 10 },
    separator: { height: 1, marginLeft: Metric.GUTTER, backgroundColor: PaperInk.LINE },
    title: { fontSize: 20, fontWeight: '800', color: PaperInk.TEXT },
});
