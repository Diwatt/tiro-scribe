import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { CueDivider, Text, TranscriptEntry } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import {
    DecimalLabel,
    type SpeakerTalkTimeline,
    TranscriptLine,
    type TurnCue,
    TurnCueKind,
} from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { SpeakerTimelineBar } from '../Voice/SpeakerTimelineBar';
import { TurnAccessory } from '../Voice/TurnAccessory';
import { TurnSegments } from '../Voice/TurnSegments';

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
                return LL.encounterScreen.overlap({ seconds });
            case TurnCueKind.Silence:
                return LL.encounterScreen.silence({ seconds });
            case TurnCueKind.ResponseDelay:
                return LL.encounterScreen.responseDelay({ seconds });
        }
    };

    const hasTimingCue = lines.some((line) => line.timing.cue !== null);

    return (
        <View style={STYLES.list}>
            <SpeakerTimelineBar timeline={timeline} />
            {hasTimingCue ? <Text style={STYLES.note}>{LL.encounterScreen.timingNote()}</Text> : null}
            {lines.length === 0 ? <Text style={STYLES.empty}>{LL.encounterScreen.noSpeechDetected()}</Text> : null}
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

const STYLES = StyleSheet.create({
    empty: {
        fontSize: 13,
        lineHeight: 18,
        color: PaperInk.TEXT_MUTED,
        textAlign: 'center',
        paddingVertical: 28,
        paddingHorizontal: 6,
    },
    list: { paddingTop: 2 },
    note: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED, paddingHorizontal: 6, marginBottom: 14 },
});
