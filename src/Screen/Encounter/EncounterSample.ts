import { RecentMark, Speaker } from '@/Components/Kit';
import {
    EncounterPreview,
    EncounterVoice,
    HabitRange,
    HabitStatus,
    JointShift,
    MeasureTrend,
    MeasureTrendKind,
    PaceKind,
    PaceNote,
    RejectedMeasure,
    RejectedMeasureKind,
    ShiftDirection,
    ShiftedMeasure,
    TranscriptLine,
    TranscriptSegment,
    TurnCue,
    TurnCueKind,
    TurnTiming,
    VoiceMeasure,
    VoiceMeasureKind,
    VoiceTrack,
} from '@/Screen/Display';

/** Hard-coded placeholder encounter for the screens, until real transcripts and voice measures are wired. Invented content. */
export class EncounterSample {
    public static readonly DURATION_MINUTES = 52;
    public static readonly ID = 'sample';
    public static readonly RANK = 12;
    public static readonly PATIENT_NAME = 'Subject Lotus';
    public static readonly TITLE = 'Wednesday 4 Nov. · 10:30';

    public static readonly PREVIEW: EncounterPreview = EncounterPreview.create(
        EncounterSample.ID,
        EncounterSample.PATIENT_NAME,
        'Wed.',
        'Back on the week, more regular sleep, work…',
    );

    public static readonly LINES: ReadonlyArray<TranscriptLine> = [
        TranscriptLine.create(Speaker.Therapist, 'How has the week been since last time?', '02:14'),
        TranscriptLine.create(
            Speaker.Patient,
            'Rather better. I sleep a little more, I wake up less at night.',
            '02:20',
            TurnTiming.create(TurnCue.create(TurnCueKind.ResponseDelay, 2400)),
        ),
        TranscriptLine.create(Speaker.Therapist, 'What changed, in your view?', '02:41'),
        TranscriptLine.createSegmented(
            Speaker.Patient,
            [
                TranscriptSegment.speech('I went back to work, mornings only. It makes me get up. And in the evening I am tired,'),
                TranscriptSegment.pause(2100),
                TranscriptSegment.speech('so I stay off my phone.'),
            ],
            '02:47',
            TurnTiming.create(TurnCue.create(TurnCueKind.ResponseDelay, 1100), PaceNote.create(PaceKind.Fast, 172)),
        ),
        TranscriptLine.create(Speaker.Therapist, 'And at the weekend, do you', '03:12', TurnTiming.createInterrupted()),
        TranscriptLine.create(
            Speaker.Patient,
            'The weekend is the same, I see people.',
            '03:14',
            TurnTiming.create(TurnCue.create(TurnCueKind.Overlap, 1300)),
        ),
        TranscriptLine.create(Speaker.Therapist, 'And with your sister, could you talk again?', '03:18'),
        TranscriptLine.createSegmented(
            Speaker.Patient,
            [
                TranscriptSegment.speech('Not really.'),
                TranscriptSegment.pause(3400),
                TranscriptSegment.speech('We met on Sunday, it was tense.'),
            ],
            '03:26',
            TurnTiming.create(TurnCue.create(TurnCueKind.ResponseDelay, 4900), PaceNote.create(PaceKind.Slow, 96)),
        ),
    ];

    public static readonly VOICE: EncounterVoice = EncounterVoice.create(
        HabitStatus.create(8, 24, true),
        EncounterSample.measures(true),
        JointShift.create(
            [
                ShiftedMeasure.create(VoiceMeasureKind.MedianPitch, ShiftDirection.Up),
                ShiftedMeasure.create(VoiceMeasureKind.PitchVariability, ShiftDirection.Up),
                ShiftedMeasure.create(VoiceMeasureKind.LongPauses, ShiftDirection.Up),
            ],
            2,
        ),
        [RejectedMeasure.create(RejectedMeasureKind.Pause, 38, 38000, '41:10')],
        EncounterSample.getPitch(),
        VoiceTrack.create([118, 131, 158, 144, 124, 101, 78, 92, 136, 152, 141], 0, 180),
        EncounterSample.getIntensity(),
        EncounterSample.DURATION_MINUTES,
    );

    public static readonly VOICE_EARLY: EncounterVoice = EncounterVoice.create(
        HabitStatus.create(3, 21, true),
        EncounterSample.measures(false),
        null,
        [
            RejectedMeasure.create(RejectedMeasureKind.Pitch, 512, 40000),
            RejectedMeasure.create(RejectedMeasureKind.Pause, 41, 41000, '18:02'),
            RejectedMeasure.create(RejectedMeasureKind.Pace, 410),
        ],
        EncounterSample.getPitch(),
        VoiceTrack.create([128, 140, 133, 121, 137, 142, 129, 118, 131, 139, 135], 0, 180),
        EncounterSample.getIntensity(),
        EncounterSample.DURATION_MINUTES,
    );

    private static getIntensity(): VoiceTrack {
        const values = Array.from({ length: 52 }, (_, index) => 62 - 18 * Math.sin((index / 51) * Math.PI) + (index % 5) * 1.5);

        return VoiceTrack.create(values, 30, 75);
    }

    private static measures(hasHabit: boolean): ReadonlyArray<VoiceMeasure> {
        const habit = (low: number, high: number, median: number): HabitRange | null =>
            hasHabit ? HabitRange.create(low, high, median) : null;
        const recent = (...outOfRange: number[]): ReadonlyArray<RecentMark> =>
            [0, 1, 2, 3, 4, 5].map((index) => {
                if (!hasHabit) {
                    return index < 3 ? RecentMark.Missing : RecentMark.InRange;
                }

                return outOfRange.includes(index) ? RecentMark.OutOfRange : RecentMark.InRange;
            });
        const trend = (kind: MeasureTrendKind, nbEncounters: number): MeasureTrend | null =>
            hasHabit ? MeasureTrend.create(kind, nbEncounters) : null;

        return [
            VoiceMeasure.create(
                VoiceMeasureKind.MedianPitch,
                hasHabit ? 186 : 204,
                140,
                hasHabit ? 200 : 280,
                habit(163, 174, 169),
                recent(3, 4, 5),
                trend(MeasureTrendKind.Above, 3),
            ),
            VoiceMeasure.create(
                VoiceMeasureKind.PitchVariability,
                hasHabit ? 3.9 : 1.6,
                hasHabit ? 1 : 0,
                hasHabit ? 5 : 6,
                habit(2.4, 3.4, 2.9),
                recent(4, 5),
                trend(MeasureTrendKind.Above, 2),
            ),
            VoiceMeasure.create(VoiceMeasureKind.Pace, hasHabit ? 124 : 138, 80, 180, habit(116, 147, 131), recent()),
            VoiceMeasure.create(
                VoiceMeasureKind.LongPauses,
                hasHabit ? 31 : 9,
                0,
                40,
                habit(11, 23, 16),
                recent(4, 5),
                trend(MeasureTrendKind.Rising, 5),
            ),
            VoiceMeasure.create(VoiceMeasureKind.ResponseDelay, hasHabit ? 1.4 : 0.4, 0, 4, habit(0.9, 2.1, 1.3), recent()),
            VoiceMeasure.create(VoiceMeasureKind.TalkTime, hasHabit ? 58 : 63, 30, 90, habit(51, 67, 60), recent()),
            VoiceMeasure.create(VoiceMeasureKind.TurnLength, hasHabit ? 14 : 11, 0, 30, habit(9, 16, 12), recent()),
            VoiceMeasure.create(VoiceMeasureKind.Overlaps, hasHabit ? 3 : 2, 0, 15, habit(1, 6, 3), recent(1)),
            VoiceMeasure.create(
                VoiceMeasureKind.IntensityVariability,
                hasHabit ? 6.1 : 5.8,
                2,
                11,
                habit(5.2, 7.4, 6.3),
                recent(),
            ),
        ];
    }

    private static getPitch(): VoiceTrack {
        const values = Array.from(
            { length: 52 },
            (_, index) => 192 - 22 * Math.exp(-(((index - 27) / 9) ** 2)) + ((index * 7) % 9) - 4,
        );

        return VoiceTrack.create(
            values,
            130,
            250,
            values.map((value) => value - 20),
            values.map((value) => value + 20),
        );
    }
}
