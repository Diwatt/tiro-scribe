import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CueDivider, PauseMark, TranscriptEntry } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { DecimalLabel, PaceKind, TranscriptLine, type TurnCue, TurnCueKind } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    lines: ReadonlyArray<TranscriptLine>;
}

/** Transcript with timing cues only: response delays, long silences, overlaps and out-of-range pace. */
export function EncounterTranscriptTab({ lines }: Props): React.JSX.Element {
    const { LL, locale } = useLocalization();
    const cueLabel = (cue: TurnCue): string => {
        const seconds = DecimalLabel.formatSeconds(cue.durationMs, locale);
        switch (cue.kind) {
            case TurnCueKind.Overlap:
                return LL.encounterDetail.overlap({ seconds });
            case TurnCueKind.Silence:
                return LL.encounterDetail.silence({ seconds });
            case TurnCueKind.ResponseDelay:
                return LL.encounterDetail.responseDelay({ seconds });
        }
    };

    return (
        <View style={STYLES.list}>
            <Text style={STYLES.note}>{LL.encounterDetail.timingNote()}</Text>
            {lines.map((line, index) => {
                const { cue, pace, isInterrupted } = line.timing;
                const paceLabel = pace
                    ? pace.kind === PaceKind.Fast
                        ? LL.encounterDetail.paceFast({ rate: pace.wordsPerMinute })
                        : LL.encounterDetail.paceSlow({ rate: pace.wordsPerMinute })
                    : null;
                const doubtMark = line.isAttributionUncertain ? <Text style={STYLES.doubt}>?</Text> : null;

                return (
                    <View key={line.id}>
                        {cue ? (
                            <CueDivider
                                label={cueLabel(cue)}
                                isNotable={cue.isNotable()}
                                isOverlap={cue.kind === TurnCueKind.Overlap}
                            />
                        ) : null}
                        <TranscriptEntry
                            speaker={line.speaker}
                            speakerLabel={line.speakerLabel}
                            text={line.text}
                            time={line.time}
                            isFirstOfGroup={TranscriptLine.isFirstOfGroup(lines, index)}
                            isLastOfGroup={TranscriptLine.isLastOfGroup(lines, index)}
                            headerAccessory={
                                doubtMark || paceLabel ? (
                                    <>
                                        {doubtMark}
                                        {paceLabel ? <Text style={STYLES.pace}>{paceLabel}</Text> : null}
                                    </>
                                ) : null
                            }
                            content={
                                <>
                                    {line.segments.map((segment, segmentIndex) =>
                                        segment.isPause() ? (
                                            <PauseMark
                                                // biome-ignore lint/suspicious/noArrayIndexKey: segments keep their reading order
                                                key={segmentIndex}
                                                label={LL.encounterDetail.pauseShort({
                                                    seconds: DecimalLabel.formatSeconds(segment.durationMs, locale),
                                                })}
                                                accessibilityLabel={LL.encounterDetail.pauseLong({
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
                            }
                        />
                    </View>
                );
            })}
        </View>
    );
}

const STYLES = StyleSheet.create({
    cut: { color: PaperInk.TEXT_SOFT },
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
    list: { paddingTop: 2 },
    note: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED, paddingHorizontal: 6, marginBottom: 14 },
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
