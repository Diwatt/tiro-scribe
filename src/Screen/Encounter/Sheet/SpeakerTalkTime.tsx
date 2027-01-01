import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { SpeakerTalk } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalk';

interface Props {
    color: string;
    label: string;
    sharePercent: number | null;
    talk: SpeakerTalk;
}

/** One speaker's talking facts on a single line: colored dot, bold name, then
 * spoken minutes, turns and share of the speaking time. */
export function SpeakerTalkTime({ color, label, sharePercent, talk }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const shareLabel =
        sharePercent === null ? '' : ` · ${LL.encounterScreen.talkShare({ percent: sharePercent })}`;

    return (
        <View style={STYLES.row}>
            <View style={[STYLES.dot, { backgroundColor: color }]} />
            <Text style={STYLES.label} numberOfLines={1}>
                {label}
            </Text>
            <Text style={STYLES.numbers} numberOfLines={1}>
                {`${LL.encounterScreen.durationMinutes({ nb: talk.getSpokenMinutes() })} · ${talk.nbTurns === 1 ? LL.encounterScreen.talkTurnOne() : LL.encounterScreen.talkTurns({ nb: talk.nbTurns })}${shareLabel}`}
            </Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    dot: {
        borderRadius: 5,
        height: 10,
        width: 10,
    },
    label: {
        color: PaperInk.TEXT,
        fontSize: 13,
        fontWeight: '700',
        flexShrink: 1,
    },
    numbers: {
        color: PaperInk.TEXT_MUTED,
        flexShrink: 1,
        fontSize: 13,
    },
    row: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
    },
});
