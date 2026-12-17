import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { SpeakerTalk } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    color: string;
    label: string;
    share: number | null;
    talk: SpeakerTalk;
}

/** One speaker's talking facts: colored dot, name, then spoken minutes,
 * turns and share of the speaking time. */
export function SpeakerTalkRow({ color, label, share, talk }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const shareLabel = share === null ? '' : ` · ${LL.encounterScreen.talkShare({ percent: Math.round(share * 100) })}`;

    return (
        <View style={STYLES.row}>
            <View style={[STYLES.dot, { backgroundColor: color }]} />
            <Text style={STYLES.label}>{label}</Text>
            <Text style={STYLES.numbers}>
                {`${LL.encounterScreen.durationMinutes({ nb: talk.getSpokenMinutes() })} · ${LL.encounterScreen.talkTurns({ nb: talk.nbTurns })}${shareLabel}`}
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
        fontWeight: '600',
        width: 76,
    },
    numbers: {
        color: PaperInk.TEXT_MUTED,
        flex: 1,
        fontSize: 13,
        fontVariant: ['tabular-nums'],
    },
    row: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
    },
});
