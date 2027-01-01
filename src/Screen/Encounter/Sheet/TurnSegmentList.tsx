import type React from 'react';
import { StyleSheet } from 'react-native';
import { PauseMark, Text } from '@/Components';
import { DecimalLabel, useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { TranscriptSegment } from '@/ViewModel/Encounter/Sheet/Value/TranscriptSegment';

interface Props {
    segments: readonly TranscriptSegment[];
    isInterrupted: boolean;
}

/** The words and pause marks of one turn: the reading order is the stored one. */
export function TurnSegmentList({ segments, isInterrupted }: Props): React.JSX.Element {
    const { LL, locale } = useLocalization();

    return (
        <>
            {segments.map((segment, segmentIndex) =>
                segment.isPause() ? (
                    <PauseMark
                        // biome-ignore lint/suspicious/noArrayIndexKey: segments keep their reading order
                        key={segmentIndex}
                        label={LL.encounterScreen.pauseShort({
                            seconds: DecimalLabel.formatSeconds(segment.durationMs, locale),
                        })}
                        accessibilityLabel={LL.encounterScreen.pauseLong({
                            seconds: DecimalLabel.formatSeconds(segment.durationMs, locale),
                        })}
                    />
                ) : (
                    // biome-ignore lint/suspicious/noArrayIndexKey: segments keep their reading order
                    <Text key={segmentIndex}>{`${segmentIndex ? ' ' : ''}${segment.text} `}</Text>
                ),
            )}
            {isInterrupted ? <Text style={STYLES.cut}>…</Text> : null}
        </>
    );
}

const STYLES = StyleSheet.create({
    cut: { color: PaperInk.TEXT_SOFT },
});
