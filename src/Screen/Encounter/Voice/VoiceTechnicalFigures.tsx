import { ChevronDown, ChevronUp } from 'lucide-react-native';
import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { type ComparedVoiceReading, DecimalLabel, type VoiceChange } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import { VoiceWording } from './VoiceWording';

interface Props {
    change: VoiceChange;
    reading: ComparedVoiceReading;
}

/** The exact figures behind a change, folded by default: the therapist never needs them to read the screen. */
export function VoiceTechnicalFigures({ change, reading }: Props): React.JSX.Element {
    const { LL, locale } = useLocalization();
    const [isOpen, setIsOpen] = useState(false);
    const Chevron = isOpen ? ChevronUp : ChevronDown;
    const unit = VoiceWording.getUnit(LL, change.kind);
    const rows = [
        {
            label: LL.voiceTab.technicalValue(),
            value: `${VoiceWording.formatValue(change.kind, change.value, locale)} ${unit}`,
        },
        {
            label: LL.voiceTab.technicalHabit(),
            value: LL.voiceTab.range({
                low: VoiceWording.formatValue(change.kind, change.habitLow, locale),
                high: VoiceWording.formatValue(change.kind, change.habitHigh, locale),
                unit,
            }),
        },
        {
            label: LL.voiceTab.technicalGap(),
            value: LL.voiceTab.technicalGapValue({
                amount: DecimalLabel.format(Math.abs(change.robustZScore), locale, 1),
            }),
        },
        { label: LL.voiceTab.technicalReference(), value: String(reading.nbHabitEncounters) },
        { label: LL.voiceTab.technicalSpoken(), value: LL.voiceTab.minutes({ minutes: reading.spokenMinutes }) },
        { label: LL.voiceTab.technicalExcluded(), value: String(reading.nbExcludedTurns) },
    ];

    return (
        <View style={STYLES.card}>
            <Pressable
                style={STYLES.header}
                onPress={() => setIsOpen(!isOpen)}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
            >
                <Text style={STYLES.title}>{LL.voiceTab.technicalTitle()}</Text>
                <Chevron size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
            </Pressable>
            {isOpen
                ? rows.map((row) => (
                      <View key={row.label} style={STYLES.row}>
                          <Text style={STYLES.label}>{row.label}</Text>
                          <Text style={STYLES.value}>{row.value}</Text>
                      </View>
                  ))
                : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        borderRadius: 20,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    header: {
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
    },
    label: { flexShrink: 1, fontSize: 13, color: PaperInk.TEXT_MUTED },
    row: {
        minHeight: 38,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingHorizontal: 14,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
    },
    title: { fontSize: 14, fontWeight: '600', color: PaperInk.INK_PRESSED },
    value: { fontSize: 13, color: PaperInk.TEXT, fontVariant: [Typeface.TABULAR_NUMS] },
});
