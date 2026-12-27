import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
    EncounterComparabilityIssue,
    EncounterProsodyMeasurement,
    ProsodyMeasureKind,
    ProsodyStep,
    ProsodyTrack,
    VoiceHistoryEntry,
} from '@/Pipeline';

dayjs.extend(utc);

const TRACK = new ProsodyTrack([], 0, 1);

const readingOf = (values: ReadonlyMap<ProsodyMeasureKind, number>): EncounterProsodyMeasurement =>
    new EncounterProsodyMeasurement(
        values,
        [],
        300_000,
        20,
        20,
        0,
        null,
        true,
        ProsodyStep.DSP_VERSION,
        '1.0.0',
        TRACK,
        TRACK,
        TRACK,
        600_000,
        20,
        'Pixel 10a',
    );

describe('VoiceHistoryEntry', () => {
    it('builds an included point with the measure value and the encounter bounds', () => {
        const date = dayjs.utc('2026-09-02T10:00:00Z');
        const entry = new VoiceHistoryEntry(
            'enc-1',
            date,
            readingOf(new Map([[ProsodyMeasureKind.MedianPitch, 154]])),
            false,
            null,
        );

        const point = entry.getPointOf(ProsodyMeasureKind.MedianPitch);

        expect(point.encounterId).toBe('enc-1');
        expect(point.date).toBe(date);
        expect(point.value).toBe(154);
        expect(point.isExcluded).toBe(false);
        expect(point.exclusionReason).toBeNull();
        expect(point.isCurrentEncounter).toBe(false);
    });

    it('builds an excluded point with its reason and the current flag', () => {
        const entry = new VoiceHistoryEntry(
            'enc-2',
            dayjs.utc('2026-09-09T10:00:00Z'),
            readingOf(new Map()),
            true,
            EncounterComparabilityIssue.NoisyRoom,
        );

        const point = entry.getPointOf(ProsodyMeasureKind.MedianPitch);

        expect(point.value).toBeNull();
        expect(point.isExcluded).toBe(true);
        expect(point.exclusionReason).toBe(EncounterComparabilityIssue.NoisyRoom);
        expect(point.isCurrentEncounter).toBe(true);
    });
});
