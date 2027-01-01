import dayjs from 'dayjs';
import { Speaker } from '@/Entity';
import { Container } from '@/Core/Container';
import { SpeakerAttribution, SpeechTurn } from '@/Entity';
import {
    EncounterComparabilityIssue,
    EncounterContext,
    EncounterProsodyComparison,
    HabitRange,
    HabitStatus,
    MeasureTrend,
    MeasureTrendKind,
    ProsodyMeasure,
    ProsodyMeasureKind,
    ProsodyTrack,
    ProsodyTrackSet,
    RecentMark,
    RecordingContext,
    VoiceHistory,
    VoiceHistoryPoint,
    VoiceHistorySeries,
} from '@/Pipeline';
import { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { PaceKind, PaceNote } from '@/ViewModel/Encounter/Sheet/Value/PaceNote';
import { SpeakerTalk } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalk';
import { SpeakerTalkTimeline } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalkTimeline';
import { TranscriptLine } from '@/ViewModel/Encounter/Sheet/Value/TranscriptLine';
import { TranscriptMark } from '@/ViewModel/Encounter/Sheet/Value/TranscriptMark';
import { TranscriptSegment } from '@/ViewModel/Encounter/Sheet/Value/TranscriptSegment';
import { TurnCue, TurnCueKind } from '@/ViewModel/Encounter/Sheet/Value/TurnCue';
import { TurnTiming } from '@/ViewModel/Encounter/Sheet/Value/TurnTiming';
import { type VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';

/** Hard-coded placeholder encounter for the screens, until real transcripts are wired, plus voice readings built from invented prosody reports. */
export class EncounterSample {
    public static readonly DURATION_MINUTES = 52;
    public static readonly DURATION_MS = EncounterSample.DURATION_MINUTES * SpeakerTalk.MS_PER_MINUTE;
    public static readonly ID = 'sample';
    public static readonly PATIENT_NAME = 'Subject Lotus';
    public static readonly TITLE = 'Wednesday 4 Nov. · 10:30';

    public static readonly PREVIEW: EncounterPreviewView = new EncounterPreviewView(
        EncounterSample.ID,
        EncounterSample.PATIENT_NAME,
        'L',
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
            new TranscriptMark(new TurnTiming(new TurnCue(TurnCueKind.ResponseDelay, 2400))),
        ),
        TranscriptLine.create('sample-2', Speaker.Therapist, 'You', 'What changed, in your view?', '02:41'),
        new TranscriptLine(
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
            new TranscriptMark(new TurnTiming(new TurnCue(TurnCueKind.ResponseDelay, 1100), new PaceNote(PaceKind.Fast, 172))),
        ),
        TranscriptLine.create(
            'sample-4',
            Speaker.Therapist,
            'You',
            'And at the weekend, do you',
            '03:12',
            new TranscriptMark(TurnTiming.createInterrupted()),
        ),
        TranscriptLine.create(
            'sample-5',
            Speaker.Patient,
            'Subject',
            'The weekend is the same, I see people.',
            '03:14',
            new TranscriptMark(new TurnTiming(new TurnCue(TurnCueKind.Overlap, 1300))),
        ),
        TranscriptLine.create(
            'sample-6',
            Speaker.Therapist,
            'You',
            'And with your sister, could you talk again?',
            '03:18',
        ),
        new TranscriptLine(
            'sample-7',
            Speaker.Patient,
            'Subject',
            [
                TranscriptSegment.speech('Not really.'),
                TranscriptSegment.pause(3400),
                TranscriptSegment.speech('We met on Sunday, it was tense.'),
            ],
            '03:26',
            new TranscriptMark(new TurnTiming(new TurnCue(TurnCueKind.ResponseDelay, 4900), new PaceNote(PaceKind.Slow, 96))),
        ),
    ];

    public static readonly TURNS: readonly SpeechTurn[] = [
        new SpeechTurn('sample-turn-0', 134_000, 138_500, 'How has the week been since last time?', 0.9, new SpeakerAttribution('therapist')),
        new SpeechTurn('sample-turn-1', 140_000, 152_500, 'Rather better. I sleep a little more, I wake up less at night.', 0.9, new SpeakerAttribution('patient')),
        new SpeechTurn('sample-turn-2', 161_000, 164_000, 'What changed, in your view?', 0.9, new SpeakerAttribution('therapist')),
        new SpeechTurn('sample-turn-3', 165_000, 216_000, 'I went back to work, mornings only. It makes me get up. And in the evening I am tired, so I stay off my phone.', 0.9, new SpeakerAttribution('patient')),
        new SpeechTurn('sample-turn-4', 220_000, 228_500, 'And at the weekend, do you see people?', 0.9, new SpeakerAttribution('therapist')),
        new SpeechTurn('sample-turn-5', 229_000, 240_000, 'The weekend is the same, I see people.', 0.9, new SpeakerAttribution('patient')),
        new SpeechTurn('sample-turn-6', 246_000, 252_000, 'And with your sister, could you talk again?', 0.9, new SpeakerAttribution('therapist')),
        new SpeechTurn('sample-turn-7', 1_456_000, 1_512_000, 'We met on Sunday, it was tense. I left early.', 0.9, new SpeakerAttribution('patient')),
        new SpeechTurn('sample-turn-8', 1_516_000, 1_522_500, 'What made it tense?', 0.9, new SpeakerAttribution('therapist')),
        new SpeechTurn('sample-turn-9', 2_620_000, 2_745_000, 'She asked about work again. I did not want to explain, I changed the subject and we stopped there.', 0.9, new SpeakerAttribution('patient')),
    ];

    public static readonly TIMELINE: SpeakerTalkTimeline = SpeakerTalkTimeline.of(
        EncounterSample.TURNS,
        EncounterSample.DURATION_MS,
    );

    public static readonly VOICE: VoiceComparisonView = EncounterSample.readVoice(new HabitStatus(8, 24, true), true);
    public static readonly VOICE_STABLE: VoiceComparisonView = EncounterSample.readVoice(new HabitStatus(8, 24, true), false);
    public static readonly VOICE_BUILDING: VoiceComparisonView = EncounterSample.readVoice(
        new HabitStatus(4, 21, true),
        false,
        [],
        EncounterSample.getEarlierHistory(),
    );
    public static readonly VOICE_NOT_COMPARABLE: VoiceComparisonView = EncounterSample.readVoice(
        new HabitStatus(8, 24, false),
        false,
        [EncounterComparabilityIssue.NotEnoughSpeech],
    );
    public static readonly VOICE_UNAVAILABLE: VoiceComparisonView = Container.get(VoiceTabPresenter).getView(null);
    public static readonly VOICE_PROCESSING: VoiceComparisonView = Container.get(VoiceTabPresenter).getView(
        null,
        null,
        true,
    );

    /** Four invented earlier encounters, then the read one: a higher pitch, the rest alike. */
    private static getEarlierHistory(): VoiceHistory {
        const seriesOf = (kind: ProsodyMeasureKind, values: readonly number[]): VoiceHistorySeries =>
            new VoiceHistorySeries(
                kind,
                values.map(
                    (value, index) =>
                        new VoiceHistoryPoint(
                            `sample-${index}`,
                            dayjs('2026-10-07').add(index * 7, 'day'),
                            value,
                            false,
                            null,
                            index === values.length - 1,
                        ),
                ),
                null,
            );

        return new VoiceHistory(
            new Map([
                [ProsodyMeasureKind.MedianPitch, seriesOf(ProsodyMeasureKind.MedianPitch, [141, 145, 143, 147, 158])],
                [
                    ProsodyMeasureKind.ArticulationRate,
                    seriesOf(ProsodyMeasureKind.ArticulationRate, [4.5, 4.7, 4.4, 4.8, 4.6]),
                ],
                [ProsodyMeasureKind.LongPauses, seriesOf(ProsodyMeasureKind.LongPauses, [0.8, 1, 0.7, 0.9, 0.9])],
            ]),
            new HabitStatus(4, 21, true),
            'sample-4',
        );
    }

    private static readVoice(
        status: HabitStatus,
        hasChanges: boolean,
        comparabilityIssues: readonly EncounterComparabilityIssue[] = [],
        history: VoiceHistory | null = null,
    ): VoiceComparisonView {
        const pitch = new ProsodyTrack(
            Array.from({ length: 52 }, (_, index) => 172 - 14 * Math.exp(-(((index - 27) / 9) ** 2)) + ((index * 7) % 9) - 4),
            120,
            220,
        );
        const articulation = new ProsodyTrack([4.9, 4.7, 4.4, 4.1, 4.3, 4.6, 4.8, 4.5, 4.6, 4.7, 4.8], 0, 9);
        const intensity = new ProsodyTrack(
            Array.from({ length: 52 }, (_, index) => -32 - 6 * Math.sin((index / 51) * Math.PI) + (index % 5) * 0.8),
            -50,
            -20,
        );
        const recent = (nbOut: number): readonly RecentMark[] =>
            [0, 1, 2, 3, 4].map((index) => (index >= 5 - nbOut ? RecentMark.OutOfRange : RecentMark.InRange));
        const measures = [
            new ProsodyMeasure(
                ProsodyMeasureKind.MedianPitch,
                hasChanges ? 186 : 158,
                new HabitRange(138, 170, 154, 4.6),
                recent(hasChanges ? 3 : 0),
                hasChanges ? new MeasureTrend(MeasureTrendKind.Above, 3) : null,
            ),
            new ProsodyMeasure(
                ProsodyMeasureKind.LongPauses,
                hasChanges ? 1.8 : 0.9,
                new HabitRange(0.2, 1.4, 0.8, 0.17),
                recent(hasChanges ? 2 : 0),
                hasChanges ? new MeasureTrend(MeasureTrendKind.Above, 2) : null,
            ),
            new ProsodyMeasure(ProsodyMeasureKind.ArticulationRate, 4.6, new HabitRange(3.9, 5.5, 4.7, 0.23), recent(0)),
            new ProsodyMeasure(ProsodyMeasureKind.RelativeIntensity, -2.1, new HabitRange(-6, 2, -2, 1.1), recent(0)),
            new ProsodyMeasure(ProsodyMeasureKind.TalkTime, 58, new HabitRange(44, 72, 58, 4), recent(0)),
        ];
        const report = new EncounterProsodyComparison(
            status,
            measures,
            new ProsodyTrackSet(pitch, articulation, intensity),
            new RecordingContext(30, '', ''),
            4,
            new EncounterContext(52, null, null),
            comparabilityIssues,
        );

        return Container.get(VoiceTabPresenter).getView(report, history);
    }
}
