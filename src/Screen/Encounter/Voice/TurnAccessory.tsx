import type React from 'react';
import { StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaceKind, type PaceNote } from '@/ViewModel/Encounter/Sheet/Value/PaceNote';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    isUncertain: boolean;
    pace: PaceNote | null;
}

/** The doubt mark and the pace note above one turn, when the turn carries either. */
export function TurnAccessory({ isUncertain, pace }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();
    const doubtMark = isUncertain ? <Text style={STYLES.doubt}>?</Text> : null;
    const paceLabel =
        pace === null
            ? null
            : pace.kind === PaceKind.Fast
              ? LL.encounterScreen.paceFast({ rate: pace.wordsPerMinute })
              : LL.encounterScreen.paceSlow({ rate: pace.wordsPerMinute });

    if (doubtMark === null && paceLabel === null) {
        return null;
    }

    return (
        <>
            {doubtMark}
            {paceLabel === null ? null : <Text style={STYLES.pace}>{paceLabel}</Text>}
        </>
    );
}

const STYLES = StyleSheet.create({
    doubt: {
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 10,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: PaperInk.OCHRE_SOFT,
        backgroundColor: PaperInk.OCHRE_SOFT,
        color: PaperInk.OCHRE_INK,
        fontSize: 11,
        fontWeight: '700',
    },
    pace: {
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 10,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: PaperInk.OCHRE_SOFT,
        backgroundColor: PaperInk.OCHRE_SOFT,
        color: PaperInk.OCHRE_INK,
        fontSize: 11,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
});
