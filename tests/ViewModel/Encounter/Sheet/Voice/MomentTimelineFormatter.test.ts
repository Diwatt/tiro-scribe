import { Localization } from '@/Localization';
import {
    EncounterContext,
    EncounterProsodyComparison,
    HabitRange,
    HabitStatus,
    PauseInterval,
    ProsodyMeasure,
    ProsodyMeasureKind,
    ProsodyTrack,
    ProsodyTrackSet,
    RecordingContext,
} from '@/Pipeline';
import { MomentTimelineFormatter } from '@/ViewModel/Encounter/Sheet/Voice/MomentTimelineFormatter';

const localization = new Localization();
const Ll = localization.getLL();
const EMPTY_TRACK = new ProsodyTrack([], 0, 0);

const reportOf = (durationMs: number, longPauses: readonly PauseInterval[]): EncounterProsodyComparison =>
    new EncounterProsodyComparison(
        new HabitStatus(8, 24, true),
        [new ProsodyMeasure(ProsodyMeasureKind.LongPauses, 10, new HabitRange(1, 2, 1.5, 1), [])],
        new ProsodyTrackSet(EMPTY_TRACK, EMPTY_TRACK, EMPTY_TRACK),
        new RecordingContext(30, '', ''),
        0,
        new EncounterContext(durationMs, null, null, longPauses),
        [],
    );

describe('MomentTimelineFormatter', () => {
    it('places the counted long pauses at their middle on the encounter timeline', () => {
        const report = reportOf(40_000, [new PauseInterval(5_000, 8_000), new PauseInterval(20_000, 23_000)]);

        const moments = MomentTimelineFormatter.getMoments(ProsodyMeasureKind.LongPauses, report, Ll);

        expect(moments?.positions).toEqual([expect.closeTo(0.1625, 6), expect.closeTo(0.5375, 6)]);
        expect(moments?.sentence).toBe(Ll.voiceTab.momentsMany({ count: 2 }));
        expect(moments?.firstStartMs).toBe(5_000);
    });

    it('words a single counted long pause as one', () => {
        const report = reportOf(40_000, [new PauseInterval(5_000, 8_000)]);

        const moments = MomentTimelineFormatter.getMoments(ProsodyMeasureKind.LongPauses, report, Ll);

        expect(moments?.sentence).toBe(Ll.voiceTab.momentsOne());
    });

    it('keeps a pause running past the end of the encounter on the timeline end', () => {
        const report = reportOf(10_000, [new PauseInterval(8_000, 16_000)]);

        const moments = MomentTimelineFormatter.getMoments(ProsodyMeasureKind.LongPauses, report, Ll);

        expect(moments?.positions).toEqual([1]);
    });

    it('gives no moments to a measure that is not the long pauses', () => {
        const report = reportOf(40_000, [new PauseInterval(5_000, 8_000)]);

        expect(MomentTimelineFormatter.getMoments(ProsodyMeasureKind.MedianPitch, report, Ll)).toBeNull();
    });

    it('shows no moments when the report kept no long pause', () => {
        const report = reportOf(40_000, []);

        expect(MomentTimelineFormatter.getMoments(ProsodyMeasureKind.LongPauses, report, Ll)).toBeNull();
    });

    it('shows no moments when the encounter has no duration', () => {
        const report = reportOf(0, [new PauseInterval(0, 3_000)]);

        expect(MomentTimelineFormatter.getMoments(ProsodyMeasureKind.LongPauses, report, Ll)).toBeNull();
    });
});
