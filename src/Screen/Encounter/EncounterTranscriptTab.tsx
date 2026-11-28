import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CueDivider, PauseMark, TranscriptEntry } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import {
    DecimalLabel,
    PaceKind,
    type PaceNote,
    type SpeakerTalkTimeline,
    TranscriptLine,
    type TranscriptSegment,
    type TurnCue,
    TurnCueKind,
} from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { SpeakerTimelineBar } from './SpeakerTimelineBar';

interface Props {
    lines: readonly TranscriptLine[];
    timeline: SpeakerTalkTimeline;
}

/** Transcript with timing cues only: response delays, long silences, overlaps and out-of-range pace. */
export function EncounterTranscriptTab({ lines, timeline }: Props): React.JSX.Element {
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
            <SpeakerTimelineBar timeline={timeline} />
            <Text style={STYLES.note}>{LL.encounterDetail.timingNote()}</Text>
            {lines.length === 0 ? <Text style={STYLES.empty}>{LL.encounterDetail.noSpeechDetected()}</Text> : null}
            {lines.map((line, index) => {
                const { cue, pace, isInterrupted } = line.timing;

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
                            headerAccessory={<TurnAccessory isUncertain={line.isUncertain} pace={pace} />}
                            content={<TurnSegments segments={line.segments} isInterrupted={isInterrupted} />}
                        />
                    </View>
                );
            })}
        </View>
    );
}

interface TurnAccessoryProps {
    isUncertain: boolean;
    pace: PaceNote | null;
}

/** The doubt mark and the pace note above one turn, when the turn carries either. */
function TurnAccessory({ isUncertain, pace }: TurnAccessoryProps): React.JSX.Element | null {
    const { LL } = useLocalization();
    const doubtMark = isUncertain ? <Text style={STYLES.doubt}>?</Text> : null;
    const paceLabel =
        pace === null
            ? null
            : pace.kind === PaceKind.Fast
              ? LL.encounterDetail.paceFast({ rate: pace.wordsPerMinute })
              : LL.encounterDetail.paceSlow({ rate: pace.wordsPerMinute });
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

interface TurnSegmentsProps {
    segments: readonly TranscriptSegment[];
    isInterrupted: boolean;
}

/** The words and pause marks of one turn: the reading order is the stored one. */
function TurnSegments({ segments, isInterrupted }: TurnSegmentsProps): React.JSX.Element {
    const { LL, locale } = useLocalization();

    return (
        <>
            {segments.map((segment, segmentIndex) =>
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
    );
}

const STYLES = StyleSheet.create({
    cut: { color: PaperInk.TEXT_SOFT },
    empty: {
        fontSize: 13,
        lineHeight: 18,
        color: PaperInk.TEXT_MUTED,
        textAlign: 'center',
        paddingVertical: 28,
        paddingHorizontal: 6,
    },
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
