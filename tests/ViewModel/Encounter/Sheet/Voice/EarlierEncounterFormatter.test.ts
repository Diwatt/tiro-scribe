import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Localization } from '@/Localization';
import {
    EncounterComparabilityIssue,
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryBand,
    VoiceHistoryPoint,
    VoiceHistorySeries,
} from '@/Pipeline';
import { EarlierEncounterFormatter } from '@/ViewModel/Encounter/Sheet/Voice/EarlierEncounterFormatter';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';

dayjs.extend(utc);

const localization = new Localization();
const Ll = localization.getLL();
const formatter = new EarlierEncounterFormatter(localization);

const point = (
    encounterId: string,
    value: number | null,
    options: { isCurrentEncounter?: boolean; exclusionReason?: EncounterComparabilityIssue | null } = {},
): VoiceHistoryPoint =>
    new VoiceHistoryPoint(
        encounterId,
        dayjs.utc('2026-09-02T10:00:00Z'),
        value,
        (options.exclusionReason ?? null) !== null,
        options.exclusionReason ?? null,
        options.isCurrentEncounter ?? false,
    );

const seriesOf = (kind: ProsodyMeasureKind, points: readonly VoiceHistoryPoint[]): VoiceHistorySeries =>
    new VoiceHistorySeries(kind, points, new VoiceHistoryBand(0, 1));

const historyOf = (
    map: ReadonlyMap<ProsodyMeasureKind, VoiceHistorySeries>,
    nbComparableEncounters = 1,
): VoiceHistory => new VoiceHistory(map, new HabitStatus(nbComparableEncounters, 24, true), 'current');

describe('EarlierEncounterFormatter', () => {
    describe('getPosition', () => {
        it('places a value along its fixed scale', () => {
            expect(EarlierEncounterFormatter.getPosition(ProsodyMeasureKind.MedianPitch, 170)).toBeCloseTo(0.5);
            expect(EarlierEncounterFormatter.getPosition(ProsodyMeasureKind.ArticulationRate, 4)).toBeCloseTo(0.5);
            expect(EarlierEncounterFormatter.getPosition(ProsodyMeasureKind.LongPauses, 2.5)).toBe(1);
        });

        it('clamps a value below the low bound to the edge', () => {
            expect(EarlierEncounterFormatter.getPosition(ProsodyMeasureKind.MedianPitch, 20)).toBe(0);
            expect(EarlierEncounterFormatter.getPosition(ProsodyMeasureKind.LongPauses, -3)).toBe(0);
        });

        it('clamps a value above the high bound to the edge', () => {
            expect(EarlierEncounterFormatter.getPosition(ProsodyMeasureKind.MedianPitch, 400)).toBe(1);
            expect(EarlierEncounterFormatter.getPosition(ProsodyMeasureKind.ArticulationRate, 9)).toBe(1);
        });
    });

    describe('getPreviousLabel', () => {
        it('words one earlier encounter in the singular', () => {
            expect(formatter.getPreviousLabel(new HabitStatus(1, 24, true))).toBe(Ll.voiceTab.scalePreviousOne());
        });

        it('words several earlier encounters in the plural', () => {
            expect(formatter.getPreviousLabel(new HabitStatus(3, 24, true))).toBe(
                Ll.voiceTab.scalePreviousMany({ count: 3 }),
            );
        });
    });

    describe('getScales', () => {
        it('keeps one row per measure holding this encounter and at least one counted earlier one', () => {
            const history = historyOf(
                new Map([
                    [
                        ProsodyMeasureKind.MedianPitch,
                        seriesOf(ProsodyMeasureKind.MedianPitch, [
                            point('earlier', 150),
                            point('excluded', 200, { exclusionReason: EncounterComparabilityIssue.NoisyRoom }),
                            point('current', 170, { isCurrentEncounter: true }),
                        ]),
                    ],
                    [
                        ProsodyMeasureKind.ArticulationRate,
                        seriesOf(ProsodyMeasureKind.ArticulationRate, [
                            point('excluded', 5, { exclusionReason: EncounterComparabilityIssue.NoisyRoom }),
                            point('current', 4, { isCurrentEncounter: true }),
                        ]),
                    ],
                ]),
            );

            const scales = formatter.getScales(history);

            expect(scales.map((scale) => scale.kind)).toEqual([ProsodyMeasureKind.MedianPitch]);
            expect(scales[0].name).toBe(VoiceFormatter.getMeasureName(Ll, ProsodyMeasureKind.MedianPitch));
            expect(scales[0].lowLabel).toBe(VoiceFormatter.getScaleLow(Ll, ProsodyMeasureKind.MedianPitch));
            expect(scales[0].highLabel).toBe(VoiceFormatter.getScaleHigh(Ll, ProsodyMeasureKind.MedianPitch));
            expect(scales[0].position).toBeCloseTo(0.5);
            expect(scales[0].previousPositions).toHaveLength(1);
        });

        it('drops a row without a current value', () => {
            const history = historyOf(
                new Map([
                    [
                        ProsodyMeasureKind.MedianPitch,
                        seriesOf(ProsodyMeasureKind.MedianPitch, [
                            point('earlier', 150),
                            point('current', null, { isCurrentEncounter: true }),
                        ]),
                    ],
                ]),
            );

            expect(formatter.getScales(history)).toEqual([]);
        });
    });

    describe('getSetAside', () => {
        it('returns nothing when no earlier encounter is set aside', () => {
            const history = historyOf(
                new Map([
                    [
                        ProsodyMeasureKind.MedianPitch,
                        seriesOf(ProsodyMeasureKind.MedianPitch, [
                            point('earlier', 150),
                            point('current', 170, { isCurrentEncounter: true }),
                        ]),
                    ],
                ]),
            );

            expect(formatter.getSetAside(history)).toBeNull();
        });

        it('words the latest set-aside encounter with its date and reason', () => {
            const latest = point('excluded', 200, { exclusionReason: EncounterComparabilityIssue.NoisyRoom });
            const history = historyOf(
                new Map([
                    [
                        ProsodyMeasureKind.MedianPitch,
                        seriesOf(ProsodyMeasureKind.MedianPitch, [
                            point('earlier', 150),
                            latest,
                            point('current', 170, { isCurrentEncounter: true }),
                        ]),
                    ],
                ]),
            );
            const view = formatter.getSetAside(history);
            const date = latest.date.local().format(Ll.voiceTab.setAsideDateFormat());

            expect(view?.title).toBe(Ll.voiceTab.setAsideOne());
            expect(view?.detail).toBe(
                `${date} · ${VoiceFormatter.lowerFirst(VoiceFormatter.getIssue(Ll, EncounterComparabilityIssue.NoisyRoom))}`,
            );
        });

        it('counts several set-aside encounters and still details the latest one', () => {
            const noise = point('excluded-1', 180, { exclusionReason: EncounterComparabilityIssue.NoisyRoom });
            const speech = point('excluded-2', 190, { exclusionReason: EncounterComparabilityIssue.NotEnoughSpeech });
            const history = historyOf(
                new Map([
                    [
                        ProsodyMeasureKind.MedianPitch,
                        seriesOf(ProsodyMeasureKind.MedianPitch, [
                            noise,
                            speech,
                            point('current', 170, { isCurrentEncounter: true }),
                        ]),
                    ],
                ]),
            );
            const view = formatter.getSetAside(history);

            expect(view?.title).toBe(Ll.voiceTab.setAsideMany({ count: 2 }));
            expect(view?.detail).toContain(
                VoiceFormatter.lowerFirst(VoiceFormatter.getIssue(Ll, EncounterComparabilityIssue.NotEnoughSpeech)),
            );
        });
    });
});
