import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SectionLabel, Speaker } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { SpeakerTalk, SpeakerTalkTimeline } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    timeline: SpeakerTalkTimeline;
}

/** The fiche's speaking-time facts: one bar of who spoke when on the
 * encounter time base, then each speaker's minutes, turns and share.
 * Measured facts only - the app never interprets them. */
export function SpeakerTimelineBar({ timeline }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();
    if (timeline.isEmpty()) {
        return null;
    }

    const therapistShare = timeline.patientShare === null ? null : 1 - timeline.patientShare;
    const rowOf = (label: string, color: string, talk: SpeakerTalk, share: number | null): React.JSX.Element => {
        const shareLabel = share === null ? '' : ` · ${LL.encounterDetail.talkShare({ percent: Math.round(share * 100) })}`;

        return (
            <View key={label} style={STYLES.row}>
                <View style={[STYLES.dot, { backgroundColor: color }]} />
                <Text style={STYLES.rowLabel}>{label}</Text>
                <Text style={STYLES.rowNumbers}>
                    {`${LL.encounterDetail.durationMinutes({ nb: talk.getSpokenMinutes() })} · ${LL.encounterDetail.talkTurns({ nb: talk.nbTurns })}${shareLabel}`}
                </Text>
            </View>
        );
    };

    return (
        <View style={STYLES.section}>
            <SectionLabel label={LL.encounterDetail.talkSection()} />
            {timeline.totalDurationMs > 0 ? (
                <View style={STYLES.bar}>
                    {timeline.spans.map((span) => {
                        const widthPercent = ((span.endMs - span.startMs) / timeline.totalDurationMs) * 100;
                        if (widthPercent <= 0) {
                            return null;
                        }

                        return (
                            <View
                                key={`${span.speaker}-${span.startMs}`}
                                style={[
                                    STYLES.span,
                                    {
                                        backgroundColor: getColorOf(span.speaker),
                                        left: `${(span.startMs / timeline.totalDurationMs) * 100}%`,
                                        width: `${widthPercent}%`,
                                    },
                                ]}
                            />
                        );
                    })}
                </View>
            ) : null}
            {rowOf(LL.encounter.patient(), getColorOf(Speaker.Patient), timeline.patient, timeline.patientShare)}
            {rowOf(LL.encounter.you(), getColorOf(Speaker.Therapist), timeline.therapist, therapistShare)}
        </View>
    );
}

const getColorOf = (speaker: Speaker): string => (speaker === Speaker.Therapist ? PaperInk.ACCENT : PaperInk.OCHRE);

const STYLES = StyleSheet.create({
    bar: {
        backgroundColor: PaperInk.TRACK,
        borderRadius: 5,
        height: 10,
        overflow: 'hidden',
    },
    dot: {
        borderRadius: 5,
        height: 10,
        width: 10,
    },
    row: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
    },
    rowLabel: {
        color: PaperInk.TEXT,
        fontSize: 13,
        fontWeight: '600',
        width: 76,
    },
    rowNumbers: {
        color: PaperInk.TEXT_MUTED,
        flex: 1,
        fontSize: 13,
        fontVariant: ['tabular-nums'],
    },
    section: {
        gap: 8,
        paddingBottom: 4,
    },
    span: {
        bottom: 0,
        position: 'absolute',
        top: 0,
    },
});
