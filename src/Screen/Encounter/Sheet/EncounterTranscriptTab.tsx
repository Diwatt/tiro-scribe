import type React from 'react';
import { useEffect, useRef } from 'react';
import { type LayoutChangeEvent, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { CueDivider, Text, TranscriptTurn } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { SpeakerTalkTimeline } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalkTimeline';
import { TranscriptLine } from '@/ViewModel/Encounter/Sheet/Value/TranscriptLine';
import { TurnCueKind } from '@/ViewModel/Encounter/Sheet/Value/TurnCue';
import { SpeakerTimelineBar } from './SpeakerTimelineBar';
import { TurnAccessory } from './TurnAccessory';
import { TurnSegmentList } from './TurnSegmentList';

interface Props {
    lines: readonly TranscriptLine[];
    timeline: SpeakerTalkTimeline;
    timingNote: string | null;
    focusLineId?: string | null;
    scrollRef?: React.RefObject<ScrollViewInstance | null>;
    patientKey?: string;
    patientName?: string;
}

/** Transcript with timing cues only: response delays, long silences, overlaps and out-of-range pace. */
export function EncounterTranscriptTab({
    lines,
    timeline,
    timingNote,
    focusLineId = null,
    scrollRef,
    patientKey,
    patientName,
}: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const listOffsetRef = useRef<number | null>(null);
    const lineOffsetsRef = useRef<Record<string, number>>({});
    const scrolledFocusIdRef = useRef<string | null>(null);

    useEffect(() => {
        scrolledFocusIdRef.current = null;
    }, []);

    const scrollToFocusedLine = (): void => {
        if (focusLineId === null || scrollRef?.current == null) {
            return;
        }
        if (scrolledFocusIdRef.current === focusLineId) {
            return;
        }
        const listOffset = listOffsetRef.current;
        const lineOffset = lineOffsetsRef.current[focusLineId];
        if (listOffset === null || lineOffset === undefined) {
            return;
        }
        scrolledFocusIdRef.current = focusLineId;
        scrollRef.current.scrollTo({ y: Math.max(0, listOffset + lineOffset - 12), animated: true });
    };

    const handleListLayout = (event: LayoutChangeEvent): void => {
        listOffsetRef.current = event.nativeEvent.layout.y;
        scrollToFocusedLine();
    };

    const handleLineLayout = (lineId: string, event: LayoutChangeEvent): void => {
        lineOffsetsRef.current[lineId] = event.nativeEvent.layout.y;
        scrollToFocusedLine();
    };

    return (
        <View style={STYLES.list} onLayout={handleListLayout}>
            <SpeakerTimelineBar timeline={timeline} patientName={patientName} />
            {timingNote === null ? null : <Text style={STYLES.note}>{timingNote}</Text>}
            {lines.length === 0 ? <Text style={STYLES.empty}>{LL.encounterScreen.noSpeechDetected()}</Text> : null}
            {lines.map((line, index) => {
                const { cue, pace, isInterrupted } = line.mark.timing;
                const isFocused = line.id === focusLineId;

                return (
                    <View
                        key={line.id}
                        onLayout={(event) => handleLineLayout(line.id, event)}
                        style={isFocused ? STYLES.focused : undefined}
                    >
                        {cue && line.mark.cueLabel !== null ? (
                            <CueDivider
                                label={line.mark.cueLabel}
                                isNotable={cue.isNotable()}
                                isOverlap={cue.kind === TurnCueKind.Overlap}
                            />
                        ) : null}
                        <TranscriptTurn
                            speaker={line.speaker}
                            speakerLabel={line.speakerLabel}
                            speakerInitial={line.speakerInitial}
                            text={line.text}
                            time={line.time}
                            patientKey={patientKey}
                            isFirstOfGroup={TranscriptLine.isFirstOfGroup(lines, index)}
                            isLastOfGroup={TranscriptLine.isLastOfGroup(lines, index)}
                            headerAccessory={<TurnAccessory isUncertain={line.mark.isUncertain} pace={pace} />}
                            content={<TurnSegmentList segments={line.segments} isInterrupted={isInterrupted} />}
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
    focused: {
        marginHorizontal: -6,
        paddingHorizontal: 6,
        paddingVertical: 6,
        borderRadius: 12,
        backgroundColor: PaperInk.OCHRE_WASH,
    },
    list: { paddingTop: 2 },
    note: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED, paddingHorizontal: 6, marginBottom: 14 },
});
