import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { FirstEncounterGuide } from './FirstEncounterGuide';
import { EncounterRowList } from './EncounterRowList';

interface Props {
    recent: readonly EncounterPreviewView[];
    hasQueue: boolean;
    onOpenEncounter: (id: string) => void;
    onSeeAll?: () => void;
}

/** The recent encounters, or the first-encounter guide when the list is empty. */
export function RecentEncounterPanel({ recent, hasQueue, onOpenEncounter, onSeeAll }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();

    if (recent.length === 0) {
        return hasQueue ? null : <FirstEncounterGuide />;
    }

    return (
        <View style={STYLES.section}>
            <View style={[STYLES.head, STYLES.padded]}>
                <Text style={STYLES.title} accessibilityRole="header">
                    {LL.homeScreen.recent()}
                </Text>
                {onSeeAll === undefined ? null : (
                    <Text style={STYLES.seeAll} onPress={onSeeAll} accessibilityRole="button">
                        {LL.homeScreen.seeAll()}
                    </Text>
                )}
            </View>
            <EncounterRowList encounters={recent} onOpenEncounter={onOpenEncounter} />
        </View>
    );
}

const STYLES = StyleSheet.create({
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    padded: { paddingHorizontal: 4 },
    section: { gap: 10 },
    seeAll: {
        minHeight: Metric.TOUCH,
        paddingTop: 12,
        fontSize: 15,
        fontWeight: '600',
        color: PaperInk.TEXT,
        textDecorationLine: 'underline',
    },
    title: { fontSize: 20, fontWeight: '800', color: PaperInk.TEXT },
});
