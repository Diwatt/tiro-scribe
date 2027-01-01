import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { SectionLabel } from '@/Components';
import { Speaker } from '@/Entity';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { SpeakerTalkTimeline } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalkTimeline';
import { SpeakerTalkTime } from './SpeakerTalkTime';

interface Props {
    timeline: SpeakerTalkTimeline;
    patientName?: string;
}

/** The encounter sheet's speaking-time facts: one bar of who spoke when on the
 * encounter time base, then each speaker's minutes, turns and share.
 * Measured facts only - the app never interprets them. */
export function SpeakerTimelineBar({ timeline, patientName }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();
    const getColor = (speaker: Speaker): string =>
        speaker === Speaker.Therapist ? PaperInk.LINE_STRONG : PaperInk.ACCENT_DEEP;
    if (timeline.isEmpty()) {
        return null;
    }

    const visibleSpans = timeline.getVisibleSpans();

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
                                    backgroundColor: getColor(span.speaker),
                                    left: `${timeline.getLeftPercent(span)}%`,
                                    width: `${timeline.getWidthPercent(span)}%`,
                                },
                            ]}
                        />
                    ))}
                </View>
            )}
            <SpeakerTalkTime
                color={getColor(Speaker.Patient)}
                label={patientName ?? LL.encounter.patient()}
                sharePercent={timeline.getPatientSharePercent()}
                talk={timeline.patient}
            />
            <SpeakerTalkTime
                color={getColor(Speaker.Therapist)}
                label={LL.encounter.you()}
                sharePercent={timeline.getTherapistSharePercent()}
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
