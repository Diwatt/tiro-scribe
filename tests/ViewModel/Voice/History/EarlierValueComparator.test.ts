import dayjs from 'dayjs';
import {
    EncounterComparabilityIssue,
    HabitStatus,
    ProsodyMeasureKind,
    ShiftDirection,
    VoiceHistory,
    VoiceHistoryBand,
    VoiceHistoryPoint,
    VoiceHistorySeries,
} from '@/Pipeline';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import { MeasureComparison } from '@/ViewModel/Voice/History/Value/MeasureComparison';

const comparator = new EarlierValueComparator();

const pointOf = (value: number | null, isCurrentEncounter: boolean, isExcluded = false): VoiceHistoryPoint =>
    new VoiceHistoryPoint(
        'enc',
        dayjs('2026-09-02'),
        value,
        isExcluded,
        isExcluded ? EncounterComparabilityIssue.NoisyRoom : null,
        isCurrentEncounter,
    );

const seriesOf = (
    earlier: readonly (number | null)[],
    current: number | null,
    kind = ProsodyMeasureKind.MedianPitch,
    band: VoiceHistoryBand | null = null,
): VoiceHistorySeries =>
    new VoiceHistorySeries(kind, [...earlier.map((value) => pointOf(value, false)), pointOf(current, true)], band);

describe('EarlierValueComparator', () => {
    describe('compare, before the habit', () => {
        it('reads a value above every earlier one as higher than their median', () => {
            const comparison = comparator.compare(seriesOf([104, 106, 108, 110], 119), false);

            expect(comparison?.direction).toBe(ShiftDirection.Up);
            expect(comparison?.usualValue).toBe(107);
            expect(comparison?.value).toBe(119);
            expect(comparison?.nbEncounters).toBe(1);
        });

        it('reads a value below every earlier one as lower', () => {
            expect(comparator.compare(seriesOf([104, 106, 108], 90), false)?.direction).toBe(ShiftDirection.Down);
        });

        it('reads a value inside the earlier ones, bounds included, as close to them', () => {
            expect(comparator.compare(seriesOf([104, 106, 110], 110), false)?.direction).toBeNull();
            expect(comparator.compare(seriesOf([104, 106, 110], 104), false)?.direction).toBeNull();
        });

        it('ignores a difference the displayed figures would not show', () => {
            expect(
                comparator.compare(seriesOf([0, 0, 0], 0.04, ProsodyMeasureKind.LongPauses), false)?.direction,
            ).toBeNull();
            expect(
                comparator.compare(seriesOf([0, 0, 0], 0.3, ProsodyMeasureKind.LongPauses), false)?.direction,
            ).toBe(ShiftDirection.Up);
        });

        it('compares nothing under three earlier values, missing ones left out', () => {
            expect(comparator.compare(seriesOf([104, 106], 119), false)).toBeNull();
            expect(comparator.compare(seriesOf([104, null, 106], 119), false)).toBeNull();
        });

        it('leaves the set-aside encounters out of the earlier values', () => {
            const series = new VoiceHistorySeries(
                ProsodyMeasureKind.MedianPitch,
                [pointOf(104, false), pointOf(106, false), pointOf(108, false), pointOf(300, false, true), pointOf(119, true)],
                null,
            );

            expect(comparator.compare(series, false)?.direction).toBe(ShiftDirection.Up);
        });
    });

    describe('compare, without a readable encounter', () => {
        it('compares nothing without a current value or a current encounter', () => {
            expect(comparator.compare(seriesOf([104, 106, 108], null), false)).toBeNull();
            expect(
                comparator.compare(new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], null), false),
            ).toBeNull();
        });

        it('compares nothing when the read encounter is set aside', () => {
            const series = new VoiceHistorySeries(
                ProsodyMeasureKind.MedianPitch,
                [pointOf(104, false), pointOf(106, false), pointOf(108, false), pointOf(119, true, true)],
                null,
            );

            expect(comparator.compare(series, false)).toBeNull();
        });
    });

    describe('compare, with a habit', () => {
        const band = new VoiceHistoryBand(100, 120);

        it('keeps a value inside the band as usual, even above every earlier one', () => {
            const comparison = comparator.compare(
                seriesOf([104, 106, 108, 110, 109], 119, ProsodyMeasureKind.MedianPitch, band),
                true,
            );

            expect(comparison?.direction).toBeNull();
        });

        it('reads a value outside the band as a change and counts the encounters in a row', () => {
            const comparison = comparator.compare(
                seriesOf([104, 130, 108, 125, 126], 130, ProsodyMeasureKind.MedianPitch, band),
                true,
            );

            expect(comparison?.direction).toBe(ShiftDirection.Up);
            expect(comparison?.nbEncounters).toBe(3);
            expect(comparison?.gap).toBeCloseTo(0.5);
        });

        it('stops counting at the other side of the band and at a missing value', () => {
            expect(
                comparator.compare(seriesOf([104, 106, 108, 110, 130], 90, ProsodyMeasureKind.MedianPitch, band), true)
                    ?.nbEncounters,
            ).toBe(1);
            expect(
                comparator.compare(
                    seriesOf([104, 106, 108, 130, null], 130, ProsodyMeasureKind.MedianPitch, band),
                    true,
                )?.nbEncounters,
            ).toBe(1);
        });

        it('calls nothing a change without a band, and ranks a flat band last', () => {
            expect(comparator.compare(seriesOf([104, 104, 104, 104, 104], 119), true)?.direction).toBeNull();
            expect(
                comparator.compare(
                    seriesOf([104, 104, 104], 119, ProsodyMeasureKind.MedianPitch, new VoiceHistoryBand(104, 104)),
                    true,
                )?.gap,
            ).toBe(0);
        });
    });

    it('compares every measure it can', () => {
        const history = new VoiceHistory(
            new Map([
                [ProsodyMeasureKind.MedianPitch, seriesOf([104, 106, 108], 119)],
                [ProsodyMeasureKind.LongPauses, seriesOf([0], 1, ProsodyMeasureKind.LongPauses)],
            ]),
            new HabitStatus(3, 24, true),
            'enc',
        );

        expect(comparator.compareAll(history).map((comparison) => comparison.kind)).toEqual([
            ProsodyMeasureKind.MedianPitch,
        ]);
    });

    it('keeps the differences only, strongest first', () => {
        const comparisonOf = (kind: ProsodyMeasureKind, direction: ShiftDirection | null, gap: number) =>
            new MeasureComparison(kind, 1, 1, direction, gap, 1);

        expect(
            comparator
                .getDifferences([
                    comparisonOf(ProsodyMeasureKind.MedianPitch, ShiftDirection.Up, 1),
                    comparisonOf(ProsodyMeasureKind.ArticulationRate, null, 9),
                    comparisonOf(ProsodyMeasureKind.LongPauses, ShiftDirection.Down, 2),
                ])
                .map((difference) => difference.kind),
        ).toEqual([ProsodyMeasureKind.LongPauses, ProsodyMeasureKind.MedianPitch]);
    });
});
