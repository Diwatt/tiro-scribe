import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { SectionLabel, Speaker } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { SpeakerTalkTimeline } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { SpeakerTalkRow } from './SpeakerTalkRow';

interface Props {
    timeline: SpeakerTalkTimeline;
}

/** The fiche's speaking-time facts: one bar of who spoke when on the
 * encounter time base, then each speaker's minutes, turns and share.
 * Measured facts only - the app never interprets them. */
export function SpeakerTimelineBar({ timeline }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();
    const getColorOf = (speaker: Speaker): string => (speaker === Speaker.Therapist ? PaperInk.LINE_STRONG : PaperInk.ACCENT_DEEP);
    if (timeline.isEmpty()) {
        return null;
    }

    const therapistShare = timeline.patientShare === null ? null : 1 - timeline.patientShare;
    const visibleSpans = timeline.spans.filter((span) => timeline.getWidthPercentOf(span) > 0);

    return (
        <View style={STYLES.section}>
            <SectionLabel label={LL.encounterScreen.talkSection()} />
            {timeline.totalDurationMs > 0 && (
                <View style={STYLES.bar}>
                    {visibleSpans.map((span) => (
                        <View
                            key={`${span.speaker}-${span.startMs}`}
                            style={[
                                STYLES.span,
                                {
                                    backgroundColor: getColorOf(span.speaker),
                                    left: `${timeline.getLeftPercentOf(span)}%`,
                                    width: `${timeline.getWidthPercentOf(span)}%`,
                                },
                            ]}
                        />
                    ))}
                </View>
            )}
            <SpeakerTalkRow
                color={getColorOf(Speaker.Patient)}
                label={LL.encounter.patient()}
                share={timeline.patientShare}
                talk={timeline.patient}
            />
            <SpeakerTalkRow
                color={getColorOf(Speaker.Therapist)}
                label={LL.encounter.you()}
                share={therapistShare}
                talk={timeline.therapist}
            />
        </View>
    );
}

const STYLES = StyleSheet.create({
    bar: {
        backgroundColor: PaperInk.CHIP,
        borderRadius: 7,
        height: 14,
        overflow: 'hidden',
    },
    section: {
        gap: 8,
        paddingBottom: 4,
    },
    span: {
        borderColor: PaperInk.CARD,
        borderRadius: 4,
        borderWidth: 1,
        bottom: 0,
        position: 'absolute',
        top: 0,
    },
});
