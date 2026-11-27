import { RecentMark, Speaker } from '@/Components/Kit';
import { SpeechTurn } from '@/Entity';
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
    SpeakerTalk,
    SpeakerTalkTimeline,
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
    public static readonly DURATION_MS = EncounterSample.DURATION_MINUTES * SpeakerTalk.MS_PER_MINUTE;
    public static readonly ID = 'sample';
    public static readonly PATIENT_NAME = 'Subject Lotus';
    public static readonly TITLE = 'Wednesday 4 Nov. · 10:30';

    public static readonly PREVIEW: EncounterPreview = new EncounterPreview(
        EncounterSample.ID,
        EncounterSample.PATIENT_NAME,
        'Wed.',
        'Back on the week, more regular sleep, work…',
    );

    public static readonly LINES: readonly TranscriptLine[] = [
        TranscriptLine.create('sample-0', Speaker.Therapist, 'You', 'How has the week been since last time?', '02:14'),
        TranscriptLine.create(
            'sample-1',
            Speaker.Patient,
            'Subject',
            'Rather better. I sleep a little more, I wake up less at night.',
            '02:20',
            new TurnTiming(new TurnCue(TurnCueKind.ResponseDelay, 2400)),
        ),
        TranscriptLine.create('sample-2', Speaker.Therapist, 'You', 'What changed, in your view?', '02:41'),
        TranscriptLine.createSegmented(
            'sample-3',
            Speaker.Patient,
            'Subject',
            [
                TranscriptSegment.speech(
                    'I went back to work, mornings only. It makes me get up. And in the evening I am tired,',
                ),
                TranscriptSegment.pause(2100),
                TranscriptSegment.speech('so I stay off my phone.'),
            ],
            '02:47',
            new TurnTiming(new TurnCue(TurnCueKind.ResponseDelay, 1100), new PaceNote(PaceKind.Fast, 172)),
        ),
        TranscriptLine.create(
            'sample-4',
            Speaker.Therapist,
            'You',
            'And at the weekend, do you',
            '03:12',
            TurnTiming.createInterrupted(),
        ),
        TranscriptLine.create(
            'sample-5',
            Speaker.Patient,
            'Subject',
            'The weekend is the same, I see people.',
            '03:14',
            new TurnTiming(new TurnCue(TurnCueKind.Overlap, 1300)),
        ),
        TranscriptLine.create(
            'sample-6',
            Speaker.Therapist,
            'You',
            'And with your sister, could you talk again?',
            '03:18',
        ),
        TranscriptLine.createSegmented(
            'sample-7',
            Speaker.Patient,
            'Subject',
            [
                TranscriptSegment.speech('Not really.'),
                TranscriptSegment.pause(3400),
                TranscriptSegment.speech('We met on Sunday, it was tense.'),
            ],
            '03:26',
            new TurnTiming(new TurnCue(TurnCueKind.ResponseDelay, 4900), new PaceNote(PaceKind.Slow, 96)),
        ),
    ];

    public static readonly TURNS: readonly SpeechTurn[] = [
        new SpeechTurn('sample-turn-0', 134_000, 138_500, 'How has the week been since last time?', 'therapist', 0.9),
        new SpeechTurn('sample-turn-1', 140_000, 152_500, 'Rather better. I sleep a little more, I wake up less at night.', 'patient', 0.9),
        new SpeechTurn('sample-turn-2', 161_000, 164_000, 'What changed, in your view?', 'therapist', 0.9),
        new SpeechTurn('sample-turn-3', 165_000, 216_000, 'I went back to work, mornings only. It makes me get up. And in the evening I am tired, so I stay off my phone.', 'patient', 0.9),
        new SpeechTurn('sample-turn-4', 220_000, 228_500, 'And at the weekend, do you see people?', 'therapist', 0.9),
        new SpeechTurn('sample-turn-5', 229_000, 240_000, 'The weekend is the same, I see people.', 'patient', 0.9),
        new SpeechTurn('sample-turn-6', 246_000, 252_000, 'And with your sister, could you talk again?', 'therapist', 0.9),
        new SpeechTurn('sample-turn-7', 1_456_000, 1_512_000, 'We met on Sunday, it was tense. I left early.', 'patient', 0.9),
        new SpeechTurn('sample-turn-8', 1_516_000, 1_522_500, 'What made it tense?', 'therapist', 0.9),
        new SpeechTurn('sample-turn-9', 2_620_000, 2_745_000, 'She asked about work again. I did not want to explain, I changed the subject and we stopped there.', 'patient', 0.9),
    ];

    public static readonly TIMELINE: SpeakerTalkTimeline = SpeakerTalkTimeline.of(
        EncounterSample.TURNS,
        EncounterSample.DURATION_MS,
    );

    public static readonly VOICE: EncounterVoice = new EncounterVoice(
        new HabitStatus(8, 24, true),
        EncounterSample.measures(true),
        new JointShift(
            [
                new ShiftedMeasure(VoiceMeasureKind.MedianPitch, ShiftDirection.Up),
                new ShiftedMeasure(VoiceMeasureKind.PitchVariability, ShiftDirection.Up),
                new ShiftedMeasure(VoiceMeasureKind.LongPauses, ShiftDirection.Up),
            ],
            2,
        ),
        [new RejectedMeasure(RejectedMeasureKind.Pause, 38, 38000, '41:10')],
        EncounterSample.getPitch(),
        new VoiceTrack([118, 131, 158, 144, 124, 101, 78, 92, 136, 152, 141], 0, 180),
        EncounterSample.getIntensity(),
        EncounterSample.DURATION_MINUTES,
    );

    public static readonly VOICE_EARLY: EncounterVoice = new EncounterVoice(
        new HabitStatus(3, 21, true),
        EncounterSample.measures(false),
        null,
        [
            new RejectedMeasure(RejectedMeasureKind.Pitch, 512, 40000),
            new RejectedMeasure(RejectedMeasureKind.Pause, 41, 41000, '18:02'),
            new RejectedMeasure(RejectedMeasureKind.Pace, 410),
        ],
        EncounterSample.getPitch(),
        new VoiceTrack([128, 140, 133, 121, 137, 142, 129, 118, 131, 139, 135], 0, 180),
        EncounterSample.getIntensity(),
        EncounterSample.DURATION_MINUTES,
    );

    private static getIntensity(): VoiceTrack {
        const values = Array.from(
            { length: 52 },
            (_, index) => 62 - 18 * Math.sin((index / 51) * Math.PI) + (index % 5) * 1.5,
        );

        return new VoiceTrack(values, 30, 75);
    }

    private static measures(hasHabit: boolean): readonly VoiceMeasure[] {
        const habit = (low: number, high: number, median: number): HabitRange | null =>
            hasHabit ? new HabitRange(low, high, median) : null;
        const recent = (...outOfRange: number[]): readonly RecentMark[] =>
            [0, 1, 2, 3, 4, 5].map((index) => {
                if (!hasHabit) {
                    return index < 3 ? RecentMark.Missing : RecentMark.InRange;
                }

                return outOfRange.includes(index) ? RecentMark.OutOfRange : RecentMark.InRange;
            });
        const trend = (kind: MeasureTrendKind, nbEncounters: number): MeasureTrend | null =>
            hasHabit ? new MeasureTrend(kind, nbEncounters) : null;

        return [
            new VoiceMeasure(
                VoiceMeasureKind.MedianPitch,
                hasHabit ? 186 : 204,
                140,
                hasHabit ? 200 : 280,
                habit(163, 174, 169),
                recent(3, 4, 5),
                trend(MeasureTrendKind.Above, 3),
            ),
            new VoiceMeasure(
                VoiceMeasureKind.PitchVariability,
                hasHabit ? 3.9 : 1.6,
                hasHabit ? 1 : 0,
                hasHabit ? 5 : 6,
                habit(2.4, 3.4, 2.9),
                recent(4, 5),
                trend(MeasureTrendKind.Above, 2),
            ),
            new VoiceMeasure(VoiceMeasureKind.Pace, hasHabit ? 124 : 138, 80, 180, habit(116, 147, 131), recent()),
            new VoiceMeasure(
                VoiceMeasureKind.LongPauses,
                hasHabit ? 31 : 9,
                0,
                40,
                habit(11, 23, 16),
                recent(4, 5),
                trend(MeasureTrendKind.Rising, 5),
            ),
            new VoiceMeasure(
                VoiceMeasureKind.ResponseDelay,
                hasHabit ? 1.4 : 0.4,
                0,
                4,
                habit(0.9, 2.1, 1.3),
                recent(),
            ),
            new VoiceMeasure(VoiceMeasureKind.TalkTime, hasHabit ? 58 : 63, 30, 90, habit(51, 67, 60), recent()),
            new VoiceMeasure(VoiceMeasureKind.TurnLength, hasHabit ? 14 : 11, 0, 30, habit(9, 16, 12), recent()),
            new VoiceMeasure(VoiceMeasureKind.Overlaps, hasHabit ? 3 : 2, 0, 15, habit(1, 6, 3), recent(1)),
            new VoiceMeasure(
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

        return new VoiceTrack(
            values,
            130,
            250,
            values.map((value) => value - 20),
            values.map((value) => value + 20),
        );
    }
}
