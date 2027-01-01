import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DecimalLabel, Localization } from '@/Localization';
import {
    EncounterComparabilityIssue,
    EncounterContext,
    EncounterProsodyComparison,
    HabitRange,
    HabitStatus,
    MeasureTrend,
    MeasureTrendKind,
    PauseInterval,
    ProsodyMeasure,
    ProsodyMeasureKind,
    ProsodyTrack,
    ProsodyTrackSet,
    RecentMark,
    RecordingContext,
    RegisterClassification,
    ShiftDirection,
    VoiceHistory,
    VoiceHistoryValue,
    VoiceHistorySeries,
    VoiceRegisterDistribution,
} from '@/Pipeline';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ComparedVoiceView';
import { HabitBasis } from '@/ViewModel/Encounter/Sheet/Voice/Value/HabitBasis';
import { NotComparableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/NotComparableVoiceView';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceHeadline } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';
import { ChangeRanker } from '@/ViewModel/Encounter/Sheet/Voice/ChangeRanker';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';

dayjs.extend(utc);

const localization = new Localization();
const locale = localization.getLocale();
const Ll = localization.getLL();
const earlierFormatter = new EarlierEncounterFormatter(localization);
const builder = new VoiceTabPresenter(
    localization,
    earlierFormatter,
    new EarlierValueComparator(),
    new ChangeRanker(),
);
const EMPTY_TRACK = new ProsodyTrack([], 0, 0);
const COMPARABLE = new HabitStatus(8, 24, true);
const NO_HEADLINE = new VoiceHeadline('', null, false);

const makeReport = (
    measures: readonly ProsodyMeasure[],
    status: HabitStatus = COMPARABLE,
    signalToNoiseDb: number | null = 30,
    deviceModel = '',
    habitDeviceModel = '',
    talkTimePercent: number | null = null,
    voiceRegisterDistribution: VoiceRegisterDistribution | null = null,
    comparabilityIssues: readonly EncounterComparabilityIssue[] = [],
): EncounterProsodyComparison =>
    new EncounterProsodyComparison(
        status,
        measures,
        new ProsodyTrackSet(EMPTY_TRACK, EMPTY_TRACK, EMPTY_TRACK),
        new RecordingContext(signalToNoiseDb, deviceModel, habitDeviceModel),
        3,
        new EncounterContext(52 * 60_000, talkTimePercent, voiceRegisterDistribution),
        comparabilityIssues,
    );

// Habit band 150–190 around a median of 170: half-width 20.
const PITCH_HABIT = new HabitRange(150, 190, 170, 5);

const makePitch = (value: number, trend: MeasureTrend | null = null): ProsodyMeasure =>
    new ProsodyMeasure(
        ProsodyMeasureKind.MedianPitch,
        value,
        PITCH_HABIT,
        [RecentMark.InRange, RecentMark.OutOfRange, RecentMark.Missing],
        trend,
    );

const makeInRange = (kind: ProsodyMeasureKind): ProsodyMeasure =>
    new ProsodyMeasure(kind, 10, new HabitRange(5, 15, 10, 1), []);

/** A report whose only change is the long-pause rate, with the pauses it was counted from. */
const longPauseReport = (durationMs: number, longPauses: readonly PauseInterval[]): EncounterProsodyComparison =>
    new EncounterProsodyComparison(
        COMPARABLE,
        [new ProsodyMeasure(ProsodyMeasureKind.LongPauses, 10, new HabitRange(1, 2, 1.5, 1), [], null)],
        new ProsodyTrackSet(EMPTY_TRACK, EMPTY_TRACK, EMPTY_TRACK),
        new RecordingContext(30, '', ''),
        0,
        new EncounterContext(durationMs, null, null, longPauses),
        [],
    );

const issueKinds = (reading: NotComparableVoiceView): readonly EncounterComparabilityIssue[] =>
    reading.issues.map((issue) => issue.issue);

const COUNTED_DATES = ['2026-09-02', '2026-09-09', '2026-09-16', '2026-09-23'];

/** Four counted encounters, a noisy one, then the read one; the last value of each list is the read one. */
const buildingHistory = (values: ReadonlyMap<ProsodyMeasureKind, readonly number[]>): VoiceHistory =>
    new VoiceHistory(
        new Map(
            [...values].map(([kind, kindValues]) => [
                kind,
                new VoiceHistorySeries(
                    kind,
                    [
                        ...kindValues
                            .slice(0, -1)
                            .map(
                                (value, index) =>
                                    new VoiceHistoryValue(
                                        `enc-${index}`,
                                        dayjs.utc(`${COUNTED_DATES[index]}T10:00:00Z`),
                                        value,
                                        false,
                                        null,
                                        false,
                                    ),
                            ),
                        new VoiceHistoryValue(
                            'enc-noisy',
                            dayjs.utc('2026-09-28T10:00:00Z'),
                            300,
                            true,
                            EncounterComparabilityIssue.NoisyRoom,
                            false,
                        ),
                        new VoiceHistoryValue(
                            'enc-current',
                            dayjs.utc('2026-10-12T10:00:00Z'),
                            kindValues[kindValues.length - 1] as number,
                            false,
                            null,
                            true,
                        ),
                    ],
                    null,
                ),
            ]),
        ),
        new HabitStatus(4, 24, true),
        'enc-current',
    );

const readBuilding = (values: ReadonlyMap<ProsodyMeasureKind, readonly number[]>): BuildingVoiceView =>
    builder.getView(
        makeReport([makePitch(119)], new HabitStatus(4, 24, true)),
        buildingHistory(values),
    ) as BuildingVoiceView;

describe('VoiceTabPresenter', () => {
    describe('getView', () => {
        it('reads as unavailable without a report', () => {
            expect(builder.getView(null).verdict).toBe(VoiceComparisonVerdict.Unavailable);
        });

        it('reads as unavailable when the report holds no measure', () => {
            expect(builder.getView(makeReport([])).verdict).toBe(VoiceComparisonVerdict.Unavailable);
        });

        it('reads as processing while the encounter is in the pipeline without a usable report', () => {
            expect(builder.getView(null, null, true).verdict).toBe(VoiceComparisonVerdict.Processing);
            expect(builder.getView(makeReport([]), null, true).verdict).toBe(VoiceComparisonVerdict.Processing);
        });

        it('reads the verdict from the report once it holds measures, even while processing', () => {
            expect(builder.getView(makeReport([makePitch(170)]), null, true).verdict).toBe(
                VoiceComparisonVerdict.Compared,
            );
        });

        it('sets aside an encounter the pipeline marked as noisy', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                    EncounterComparabilityIssue.NoisyRoom,
                ]),
            ) as NotComparableVoiceView;

            expect(issueKinds(reading)).toEqual([EncounterComparabilityIssue.NoisyRoom]);
        });

        it('words the reasons an encounter is set aside', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                    EncounterComparabilityIssue.NoisyRoom,
                    EncounterComparabilityIssue.OtherDevice,
                ]),
            ) as NotComparableVoiceView;

            expect(reading.issues.map((issue) => issue.label)).toEqual([
                VoiceFormatter.getIssue(Ll, EncounterComparabilityIssue.NoisyRoom),
                VoiceFormatter.getIssue(Ll, EncounterComparabilityIssue.OtherDevice),
            ]);
        });

        it('sets aside an encounter whose noise floor could not be measured, without calling it noisy', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                    EncounterComparabilityIssue.UnmeasurableNoiseFloor,
                ]),
            ) as NotComparableVoiceView;

            expect(reading).toBeInstanceOf(NotComparableVoiceView);
            expect(issueKinds(reading)).toEqual([EncounterComparabilityIssue.UnmeasurableNoiseFloor]);
            expect(issueKinds(reading)).not.toContain(EncounterComparabilityIssue.NoisyRoom);
        });

        it('compares an encounter the pipeline marked as comparable', () => {
            const reading = builder.getView(makeReport([makePitch(170)], COMPARABLE, 12));

            expect(reading.verdict).toBe(VoiceComparisonVerdict.Compared);
        });

        it('sets aside an encounter the pipeline marked as recorded on another device', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                    EncounterComparabilityIssue.OtherDevice,
                ]),
            ) as NotComparableVoiceView;

            expect(issueKinds(reading)).toEqual([EncounterComparabilityIssue.OtherDevice]);
        });

        it('cumulates the comparability issues handed by the pipeline', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], new HabitStatus(8, 24, false), 5, '', '', null, null, [
                    EncounterComparabilityIssue.NotEnoughSpeech,
                    EncounterComparabilityIssue.NoisyRoom,
                    EncounterComparabilityIssue.OtherDevice,
                ]),
            ) as NotComparableVoiceView;

            expect(issueKinds(reading)).toEqual([
                EncounterComparabilityIssue.NotEnoughSpeech,
                EncounterComparabilityIssue.NoisyRoom,
                EncounterComparabilityIssue.OtherDevice,
            ]);
        });

        it('sets aside an encounter without enough voiced coverage', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], new HabitStatus(8, 24, false), 30, '', '', null, null, [
                    EncounterComparabilityIssue.NotEnoughSpeech,
                ]),
            );

            expect(reading).toBeInstanceOf(NotComparableVoiceView);
            expect(issueKinds(reading as NotComparableVoiceView)).toEqual([
                EncounterComparabilityIssue.NotEnoughSpeech,
            ]);
            expect((reading as NotComparableVoiceView).measures.map((measure) => measure.value)).toEqual([170]);
        });

        it('sets aside an encounter with less patient speech than the history floor', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], new HabitStatus(8, 2, true), 30, '', '', null, null, [
                    EncounterComparabilityIssue.NotEnoughSpeech,
                ]),
            );

            expect(reading.verdict).toBe(VoiceComparisonVerdict.NotComparable);
        });

        it('reads as building, with nothing to compare, without a history', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], new HabitStatus(3, 24, true)),
            ) as BuildingVoiceView;

            expect(reading).toBeInstanceOf(BuildingVoiceView);
            expect(reading.progress).toEqual(earlierFormatter.getHabitProgress(new HabitStatus(3, 24, true)));
            expect(reading.context).toBeNull();
            expect(reading.headline.title).toBe(Ll.voiceTab.buildingTitle());
            expect(reading.headline.detail).toBe(
                Ll.voiceTab.buildingFirstBody({ total: HabitStatus.REQUIRED_ENCOUNTERS }),
            );
            expect(reading.earlier.differences).toEqual([]);
            expect(reading.earlier.alikeAspects).toEqual([]);
            expect(reading.measures).toHaveLength(1);
            expect(reading.footnote).toBeNull();
        });

        it('still names the set-aside encounter when too few earlier ones count', () => {
            const reading = readBuilding(new Map([[ProsodyMeasureKind.MedianPitch, [107, 119]]]));

            expect(reading.context).toBeNull();
            expect(reading.footnote).toBe(
                earlierFormatter.getSetAsideSentence(
                    buildingHistory(new Map([[ProsodyMeasureKind.MedianPitch, [107, 119]]])),
                ),
            );
        });

        it('names what differs from the earlier encounters, its median first, and what does not', () => {
            const reading = readBuilding(
                new Map([
                    [ProsodyMeasureKind.MedianPitch, [104, 106, 108, 110, 119]],
                    [ProsodyMeasureKind.ArticulationRate, [4, 4.2, 4.4, 4.6, 4.3]],
                    [ProsodyMeasureKind.LongPauses, [0, 0, 0, 0, 0]],
                ]),
            );

            expect(reading.context).toBe(Ll.voiceTab.earlierContext({ count: 4 }));
            expect(reading.headline.title).toBe(
                Ll.voiceTab.headlineOne({ first: Ll.voiceTab.headlineMedianPitchUp() }),
            );
            expect(reading.headline.detail).toBe(Ll.voiceTab.earlierRest());
            expect(reading.earlier.differences).toHaveLength(1);
            expect(reading.earlier.differences[0].title).toBe(Ll.voiceTab.titleMedianPitchUp());
            expect(reading.earlier.differences[0].figure.usual).toBe('107');
            expect(reading.earlier.differences[0].figure.value).toBe('119');
            expect(reading.earlier.alikeAspects.map((aspect) => aspect.aspect)).toEqual([VoiceAspect.Pace, VoiceAspect.Pauses]);
            expect(reading.earlier.alikeAspects[0].kind).toBe(ProsodyMeasureKind.ArticulationRate);
            expect(reading.footnote).toContain(Ll.voiceTab.footnoteEarlierFigures());
            expect(reading.footnote).toContain(
                Ll.voiceTab.footnoteEarlierLevels({ total: HabitStatus.REQUIRED_ENCOUNTERS }),
            );
            expect(reading.footnote).toContain('28');
        });

        it('says the voice matches the earlier encounters when nothing differs', () => {
            const reading = readBuilding(new Map([[ProsodyMeasureKind.MedianPitch, [104, 106, 108, 120, 119]]]));

            expect(reading.headline.title).toBe(Ll.voiceTab.earlierStableTitle());
            expect(reading.headline.isStable).toBe(true);
            expect(reading.earlier.differences).toEqual([]);
            expect(reading.footnote).not.toContain(Ll.voiceTab.footnoteEarlierFigures());
        });

        it('lists every measured aspect as usual when nothing leaves the habit', () => {
            const reading = builder.getView(
                makeReport([makePitch(170), makeInRange(ProsodyMeasureKind.TalkTime)]),
            ) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.usualAspects.map((aspect) => aspect.aspect)).toEqual([VoiceAspect.Pitch]);
            expect(reading.basis.nbHabitEncounters).toBe(8);
            expect(reading.basis.spokenMinutes).toBe(24);
            expect(reading.basis.nbExcludedTurns).toBe(3);
        });

        it('names the usual aspects', () => {
            const reading = builder.getView(makeReport([makePitch(170)])) as ComparedVoiceView;

            expect(reading.usualAspects[0].label).toBe(VoiceFormatter.getAspectName(Ll, VoiceAspect.Pitch));
        });

        it('opens on the stable headline when nothing leaves the habit', () => {
            const reading = builder.getView(makeReport([makePitch(170)])) as ComparedVoiceView;

            expect(reading.headline.isStable).toBe(true);
            expect(reading.headline.title).toBe(Ll.voiceTab.stableTitle());
        });

        it('opens on the strongest change when one leaves the habit', () => {
            const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;

            expect(reading.headline.title).toBe(
                VoiceFormatter.getTitle(Ll, ProsodyMeasureKind.MedianPitch, ShiftDirection.Up),
            );
        });

        it('turns an out-of-habit measure into a change with its usual value and figures', () => {
            const reading = builder.getView(
                makeReport([makePitch(196, new MeasureTrend(MeasureTrendKind.Above, 3))]),
            ) as ComparedVoiceView;
            const change = reading.changes[0];

            expect(change.heading.kind).toBe(ProsodyMeasureKind.MedianPitch);
            expect(change.heading.title).toBe(VoiceFormatter.getTitle(Ll, ProsodyMeasureKind.MedianPitch, ShiftDirection.Up));
            expect(change.heading.since).toBe(VoiceFormatter.getSince(Ll, 3));
            expect(change.figure.usual).toBe(VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 170, locale));
            expect(change.figure.value).toBe(VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 196, locale));
            expect(change.figure.unit).toBe(VoiceFormatter.getUnit(Ll, ProsodyMeasureKind.MedianPitch));
            expect(change.gap.level).toBe(VoiceGapLevel.Slight);
            expect(change.gap.name).toBe(VoiceFormatter.getLevelName(Ll, VoiceGapLevel.Slight));
            expect(change.explanation.definition).toBe(VoiceFormatter.getDefinition(Ll, ProsodyMeasureKind.MedianPitch));
            expect(change.explanation.todaySentence).toBe(
                Ll.voiceTab.detailToday({
                    value: change.figure.value,
                    usual: change.figure.usual,
                    unit: change.figure.unit,
                }),
            );
            expect(change.recent.marks).toEqual([RecentMark.InRange, RecentMark.OutOfRange, RecentMark.Missing]);
            expect(change.recent.since).toBe(VoiceFormatter.getRecentSince(Ll, 3));
            expect(change.recent.label).toBe(Ll.voiceTab.recentLabel({ count: 1, total: 3 }));
            expect(reading.usualAspects).toEqual([]);
            expect(change.explanation.moments).toBeNull();
        });

        it('gives a long-pause change its counted moments from the report', () => {
            const reading = builder.getView(
                longPauseReport(40_000, [new PauseInterval(5_000, 8_000), new PauseInterval(20_000, 23_000)]),
            ) as ComparedVoiceView;
            const moments = reading.changes[0].explanation.moments;

            expect(moments?.positions).toEqual([expect.closeTo(0.1625, 6), expect.closeTo(0.5375, 6)]);
            expect(moments?.firstStartMs).toBe(5_000);
        });

        it('carries the habit band and the typical spread in the technical rows', () => {
            const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;
            const unit = VoiceFormatter.getUnit(Ll, ProsodyMeasureKind.MedianPitch);
            const rows = reading.changes[0].explanation.technicalRows;

            expect(rows[1].value).toBe(
                Ll.voiceTab.range({
                    low: VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 150, locale),
                    high: VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 190, locale),
                    unit,
                }),
            );
            expect(rows[2].value).toBe(
                Ll.voiceTab.technicalGapValue({ amount: DecimalLabel.format(5.2, locale, 1) }),
            );
        });

        it('counts a change without trend as this encounter only', () => {
            const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;

            expect(reading.changes[0].heading.since).toBe(Ll.voiceTab.sinceOne());
            expect(reading.changes[0].recent.since).toBe(Ll.voiceTab.recentSinceOne());
        });

        it('keeps talk time as context only: never a change, never a usual aspect', () => {
            const outOfBandTalkTime = new ProsodyMeasure(ProsodyMeasureKind.TalkTime, 99, new HabitRange(40, 60, 50, 2), []);
            const reading = builder.getView(
                makeReport([makePitch(170), outOfBandTalkTime], COMPARABLE, 30, '', '', 63),
            ) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.usualAspects.map((aspect) => aspect.aspect)).toEqual([VoiceAspect.Pitch]);
            expect(reading.measures.map((measure) => measure.kind)).toEqual([
                ProsodyMeasureKind.MedianPitch,
                ProsodyMeasureKind.TalkTime,
            ]);
            expect(reading.measures[1].value).toBe(99);
            expect(reading.measures[1].aspect).toBeNull();
        });
    });

    it('hands the voice registries over in compared and building readings', () => {
        const distribution = new VoiceRegisterDistribution(
            60,
            10,
            10,
            5,
            15,
            new RegisterClassification(8, 1, 2),
            true,
        );

        const compared = builder.getView(
            makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, distribution),
        ) as ComparedVoiceView;
        const building = builder.getView(
            makeReport([makePitch(170)], new HabitStatus(3, 24, true), 30, '', '', null, distribution),
        ) as BuildingVoiceView;

        expect(compared.voiceRegisterDistribution).toBe(distribution);
        expect(building.voiceRegisterDistribution).toBe(distribution);
    });

    it('keeps the encounter curves out of the not-comparable reading', () => {
        const reading = builder.getView(
            makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                EncounterComparabilityIssue.NotEnoughSpeech,
            ]),
        ) as NotComparableVoiceView;

        expect(reading).toBeInstanceOf(NotComparableVoiceView);
    });
});

describe('voice reading values', () => {
    it('finds a change by its measure and tells whether any change exists', () => {
        const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;

        expect(reading.hasChanges()).toBe(true);
        expect(reading.findChange(ProsodyMeasureKind.MedianPitch)?.heading.kind).toBe(ProsodyMeasureKind.MedianPitch);
        expect(reading.findChange(ProsodyMeasureKind.TalkTime)).toBeNull();
        expect(new ComparedVoiceView([], [], NO_HEADLINE, new HabitBasis(8, 24, 0), []).hasChanges()).toBe(false);
    });

    it('counts the recent encounters out of the habit', () => {
        const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;

        expect(reading.changes[0].recent.label).toBe(Ll.voiceTab.recentLabel({ count: 1, total: 3 }));
    });
});
