import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { SectionLabel, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { VoiceRegistry, type VoiceRegistryDistribution } from '@/Pipeline';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import { VoiceWording } from './VoiceWording';

interface Props {
    distribution: VoiceRegistryDistribution | null;
}

/** The encounter's speaking registers as a share of phonation time, plus the low-regularity badge when it applies. */
export function VoiceRegistryList({ distribution }: Props): React.JSX.Element | null {
    const { LL, locale } = useLocalization();
    if (distribution === null || (distribution.nbClassifiedTurns === 0 && distribution.nbMixedTurns === 0)) {
        return null;
    }
    const rows: { registry: VoiceRegistry; percent: number }[] = [
        { registry: VoiceRegistry.Fluent, percent: distribution.fluentPercent },
        { registry: VoiceRegistry.Activated, percent: distribution.activatedPercent },
        { registry: VoiceRegistry.Slow, percent: distribution.slowPercent },
        { registry: VoiceRegistry.Fragmented, percent: distribution.fragmentedPercent },
        { registry: VoiceRegistry.Mixed, percent: distribution.mixedPercent },
    ].filter((row) => row.percent > 0);

    return (
        <View>
            <SectionLabel label={VoiceWording.getRegistriesTitle(LL)} />
            <View style={STYLES.card}>
                {rows.map((row) => (
                    <View key={row.registry} style={STYLES.row}>
                        <Text style={STYLES.label}>{VoiceWording.getRegistryName(LL, row.registry)}</Text>
                        <Text style={STYLES.value}>{`${formatPercent(row.percent, locale)} %`}</Text>
                    </View>
                ))}
                {distribution.hasLowVoiceRegularity ? (
                    <Text style={STYLES.badge}>{VoiceWording.getLowVoiceRegularity(LL)}</Text>
                ) : null}
            </View>
        </View>
    );
}

function formatPercent(percent: number, locale: string): string {
    return percent.toLocaleString(locale, { maximumFractionDigits: 0 });
}

const STYLES = StyleSheet.create({
    badge: {
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
        color: PaperInk.TEXT_MUTED,
        fontSize: 13,
        paddingHorizontal: 14,
        paddingVertical: 10,
    },
    card: {
        borderRadius: 20,
        borderWidth: 1,
        borderColor: PaperInk.LINE_BUTTON,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    label: { flexShrink: 1, fontSize: 14, color: PaperInk.TEXT },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        minHeight: 40,
        paddingHorizontal: 14,
    },
    value: { fontSize: 14, color: PaperInk.TEXT, fontVariant: [Typeface.TABULAR_NUMS] },
});
