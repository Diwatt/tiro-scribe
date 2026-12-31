import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppConfig } from '@/Core/AppConfig';
import { DecimalLabel, Localization } from '@/Localization';
import {
    EncounterComparabilityIssue,
    EncounterProsodyComparison,
    HabitRange,
    HabitStatus,
    MeasureTrend,
    MeasureTrendKind,
    ProsodyMeasure,
    ProsodyMeasureKind,
    ProsodyTrack,
    RecentMark,
    ShiftDirection,
    VoiceHistory,
    VoiceHistoryBand,
    VoiceHistoryPoint,
    VoiceHistorySeries,
    VoiceRegisterDistribution,
} from '@/Pipeline';
import { EarlierEncounterFormatter } from '@/ViewModel/Encounter/Sheet/Voice/EarlierEncounterFormatter';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ComparedVoiceView';
import { NotComparableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/NotComparableVoiceView';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceHeadline } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';

dayjs.extend(utc);

const localization = new Localization();
const locale = localization.getLocale();
const Ll = localization.getLL();
const earlierFormatter = new EarlierEncounterFormatter(localization);
const builder = new VoiceTabPresenter(
    localization,
    earlierFormatter,
    new SampleContent({ isDev: false } as unknown as AppConfig),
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
    voiceRegistries: VoiceRegisterDistribution | null = null,
    comparabilityIssues: readonly EncounterComparabilityIssue[] = [],
): EncounterProsodyComparison =>
    new EncounterProsodyComparison(
        status,
        measures,
        EMPTY_TRACK,
        EMPTY_TRACK,
        EMPTY_TRACK,
        52,
        3,
        signalToNoiseDb,
        deviceModel,
        habitDeviceModel,
        talkTimePercent,
        voiceRegistries,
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

const issueKinds = (reading: NotComparableVoiceView): readonly EncounterComparabilityIssue[] =>
    reading.issues.map((issue) => issue.issue);

const buildingHistory = (): VoiceHistory => {
    const point = (
        encounterId: string,
        value: number,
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
    const series = (kind: ProsodyMeasureKind, currentValue: number, previousValue: number): VoiceHistorySeries =>
        new VoiceHistorySeries(
            kind,
            [
                point(`${kind}-previous`, previousValue),
                point(`${kind}-excluded`, previousValue, { exclusionReason: EncounterComparabilityIssue.NoisyRoom }),
                point(`${kind}-current`, currentValue, { isCurrentEncounter: true }),
            ],
            new VoiceHistoryBand(0, 1),
        );

    return new VoiceHistory(
        new Map([
            [ProsodyMeasureKind.MedianPitch, series(ProsodyMeasureKind.MedianPitch, 170, 150)],
            [ProsodyMeasureKind.ArticulationRate, series(ProsodyMeasureKind.ArticulationRate, 4.5, 4)],
            [ProsodyMeasureKind.LongPauses, series(ProsodyMeasureKind.LongPauses, 1, 0.5)],
        ]),
        new HabitStatus(3, 24, true),
        'kind-current',
    );
};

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

        it('reads as building while the habit has too few encounters', () => {
            const reading = builder.getView(makeReport([makePitch(170)], new HabitStatus(3, 24, true)));

            expect(reading).toBeInstanceOf(BuildingVoiceView);
            expect((reading as BuildingVoiceView).nbComparableEncounters).toBe(3);
            expect((reading as BuildingVoiceView).nbRequiredEncounters).toBe(HabitStatus.REQUIRED_ENCOUNTERS);
            expect((reading as BuildingVoiceView).measures).toHaveLength(1);
            expect((reading as BuildingVoiceView).progressLabel).toBe(
                Ll.voiceTab.buildingProgress({ current: 3, total: HabitStatus.REQUIRED_ENCOUNTERS }),
            );
            expect((reading as BuildingVoiceView).body).toBe(
                Ll.voiceTab.buildingBody({
                    progress: Ll.voiceTab.buildingProgress({ current: 3, total: HabitStatus.REQUIRED_ENCOUNTERS }),
                    missing: 2,
                }),
            );
        });

        it('words the first encounter with the waiting sentence and no scales', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], new HabitStatus(0, 24, true)),
            ) as BuildingVoiceView;

            expect(reading.body).toBe(
                Ll.voiceTab.buildingFirstBody({ total: HabitStatus.REQUIRED_ENCOUNTERS }),
            );
            expect(reading.scales).toEqual([]);
            expect(reading.setAside).toBeNull();
        });

        it('words one comparable encounter in the singular', () => {
            const reading = builder.getView(
                makeReport([makePitch(170)], new HabitStatus(1, 24, true)),
            ) as BuildingVoiceView;

            expect(reading.progressLabel).toBe(
                Ll.voiceTab.buildingProgressOne({ total: HabitStatus.REQUIRED_ENCOUNTERS }),
            );
            expect(reading.previousLabel).toBe(Ll.voiceTab.scalePreviousOne());
        });

        it('hands the three fixed scales and the set-aside row over while building', () => {
            const history = buildingHistory();
            const reading = builder.getView(
                makeReport(
                    [makePitch(170), makeInRange(ProsodyMeasureKind.ArticulationRate), makeInRange(ProsodyMeasureKind.LongPauses)],
                    new HabitStatus(3, 24, true),
                ),
                history,
            ) as BuildingVoiceView;

            expect(reading.scales.map((scale) => scale.kind)).toEqual([
                ProsodyMeasureKind.MedianPitch,
                ProsodyMeasureKind.ArticulationRate,
                ProsodyMeasureKind.LongPauses,
            ]);
            expect(reading.setAside?.title).toBe(Ll.voiceTab.setAsideOne());
            expect(reading.setAside?.detail).toContain(
                VoiceFormatter.lowerFirst(
                    VoiceFormatter.getIssue(Ll, EncounterComparabilityIssue.NoisyRoom),
                ),
            );
            expect(reading.previousLabel).toBe(Ll.voiceTab.scalePreviousMany({ count: 3 }));
        });

        it('lists every measured aspect as usual when nothing leaves the habit', () => {
            const reading = builder.getView(
                makeReport([makePitch(170), makeInRange(ProsodyMeasureKind.TalkTime)]),
            ) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.usualAspects.map((aspect) => aspect.aspect)).toEqual([VoiceAspect.Pitch]);
            expect(reading.nbHabitEncounters).toBe(8);
            expect(reading.spokenMinutes).toBe(24);
            expect(reading.nbExcludedTurns).toBe(3);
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

            expect(change.kind).toBe(ProsodyMeasureKind.MedianPitch);
            expect(change.title).toBe(VoiceFormatter.getTitle(Ll, ProsodyMeasureKind.MedianPitch, ShiftDirection.Up));
            expect(change.since).toBe(VoiceFormatter.getSince(Ll, 3));
            expect(change.figure.usual).toBe(VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 170, locale));
            expect(change.figure.value).toBe(VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 196, locale));
            expect(change.figure.unit).toBe(VoiceFormatter.getUnit(Ll, ProsodyMeasureKind.MedianPitch));
            expect(change.gap.level).toBe(VoiceGapLevel.Slight);
            expect(change.gap.name).toBe(VoiceFormatter.getLevelName(Ll, VoiceGapLevel.Slight));
            expect(change.definition).toBe(VoiceFormatter.getDefinition(Ll, ProsodyMeasureKind.MedianPitch));
            expect(change.todaySentence).toBe(
                Ll.voiceTab.detailToday({
                    value: change.figure.value,
                    usual: change.figure.usual,
                    unit: change.figure.unit,
                }),
            );
            expect(change.recent).toEqual([RecentMark.InRange, RecentMark.OutOfRange, RecentMark.Missing]);
            expect(change.recentSince).toBe(VoiceFormatter.getRecentSince(Ll, 3));
            expect(change.recentLabel).toBe(Ll.voiceTab.recentLabel({ count: 1, total: 3 }));
            expect(reading.usualAspects).toEqual([]);
        });

        it('carries the habit band and the typical spread in the technical rows', () => {
            const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;
            const unit = VoiceFormatter.getUnit(Ll, ProsodyMeasureKind.MedianPitch);
            const rows = reading.changes[0].technicalRows;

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

        it('measures the gap of a downward change against the lower half of the band', () => {
            const reading = builder.getView(makeReport([makePitch(120)])) as ComparedVoiceView;

            expect(reading.changes[0].title).toBe(
                VoiceFormatter.getTitle(Ll, ProsodyMeasureKind.MedianPitch, ShiftDirection.Down),
            );
            expect(reading.changes[0].gap.level).toBe(VoiceGapLevel.Strong);
        });

        it('counts a change without trend as this encounter only', () => {
            const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;

            expect(reading.changes[0].since).toBe(Ll.voiceTab.sinceOne());
            expect(reading.changes[0].recentSince).toBe(Ll.voiceTab.recentSinceOne());
        });

        it('ranks the changes from the strongest gap', () => {
            const pauses = new ProsodyMeasure(
                ProsodyMeasureKind.LongPauses,
                4,
                new HabitRange(0, 2, 1, 0.3),
                [],
            );
            const reading = builder.getView(makeReport([makePitch(196), pauses])) as ComparedVoiceView;

            expect(reading.changes.map((change) => change.kind)).toEqual([
                ProsodyMeasureKind.LongPauses,
                ProsodyMeasureKind.MedianPitch,
            ]);
        });

        it('keeps a measure without habit out of the changes', () => {
            const withoutHabit = new ProsodyMeasure(ProsodyMeasureKind.MedianPitch, 400, null, []);
            const reading = builder.getView(makeReport([withoutHabit])) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.usualAspects.map((aspect) => aspect.aspect)).toEqual([VoiceAspect.Pitch]);
        });

        it('never turns a removed measure into a change, even far out of band', () => {
            const removed = new ProsodyMeasure(ProsodyMeasureKind.RelativeIntensity, 99, new HabitRange(-2, 2, 0, 1), []);
            const reading = builder.getView(makeReport([makePitch(170), removed])) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.measures.map((measure) => measure.kind)).toEqual([ProsodyMeasureKind.MedianPitch]);
            expect(reading.usualAspects.map((aspect) => aspect.aspect)).toEqual([VoiceAspect.Pitch]);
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

        it('appends the talk-time context from the report when no measure carries it', () => {
            const reading = builder.getView(makeReport([makePitch(170)], COMPARABLE, 30, '', '', 42)) as ComparedVoiceView;

            expect(reading.measures.map((measure) => measure.kind)).toEqual([
                ProsodyMeasureKind.MedianPitch,
                ProsodyMeasureKind.TalkTime,
            ]);
            expect(reading.measures[1].value).toBe(42);
            expect(reading.measures[1].aspect).toBeNull();
        });

        it('reads a gap as zero when the band has no width on its side', () => {
            const flat = new ProsodyMeasure(ProsodyMeasureKind.MedianPitch, 180, new HabitRange(160, 170, 170, 1), []);
            const reading = builder.getView(makeReport([flat])) as ComparedVoiceView;

            expect(reading.changes[0].gap.level).toBe(VoiceGapLevel.Slight);
        });
    });

    it('hands the voice registries over in compared and building readings', () => {
        const distribution = new VoiceRegisterDistribution(60, 10, 10, 5, 15, 8, 1, 2, true);

        const compared = builder.getView(
            makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, distribution),
        ) as ComparedVoiceView;
        const building = builder.getView(
            makeReport([makePitch(170)], new HabitStatus(3, 24, true), 30, '', '', null, distribution),
        ) as BuildingVoiceView;

        expect(compared.voiceRegistries).toBe(distribution);
        expect(building.voiceRegistries).toBe(distribution);
    });

    it('keeps every measured value, grouped by aspect in reading order', () => {
        const reading = builder.getView(
            makeReport([makeInRange(ProsodyMeasureKind.TalkTime), makePitch(196)]),
        ) as ComparedVoiceView;

        expect(reading.measures.map((measure) => measure.kind)).toEqual([
            ProsodyMeasureKind.MedianPitch,
            ProsodyMeasureKind.TalkTime,
        ]);
        expect(reading.measures[0].aspect).toBe(VoiceAspect.Pitch);
        expect(reading.measures[0].value).toBe(196);
        expect(reading.measures[1].aspect).toBeNull();
    });

    it('names each measure and its formatted value with its unit', () => {
        const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;

        expect(reading.measures[0].name).toBe(VoiceFormatter.getMeasureName(Ll, ProsodyMeasureKind.MedianPitch));
        expect(reading.measures[0].valueLabel).toBe(
            `${VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 196, locale)} ${VoiceFormatter.getUnit(Ll, ProsodyMeasureKind.MedianPitch)}`,
        );
    });

    it('keeps the encounter curves out of the not-comparable reading', () => {
        const reading = builder.getView(
            makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                EncounterComparabilityIssue.NotEnoughSpeech,
            ]),
        ) as NotComparableVoiceView;

        expect(reading).toBeInstanceOf(NotComparableVoiceView);
    });

    describe('getLevel', () => {
        it('reads a gap under the clear step as slight', () => {
            expect(builder.getLevel(1.2)).toBe(VoiceGapLevel.Slight);
        });

        it('reads a gap from the clear step as clear', () => {
            expect(builder.getLevel(VoiceTabPresenter.CLEAR_GAP_FROM)).toBe(VoiceGapLevel.Clear);
        });

        it('reads a gap from the strong step as strong', () => {
            expect(builder.getLevel(VoiceTabPresenter.STRONG_GAP_FROM)).toBe(VoiceGapLevel.Strong);
        });
    });

    describe('getAspect', () => {
        it('files each monitored measure under the aspect the therapist reads', () => {
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.ArticulationRate)).toBe(VoiceAspect.Pace);
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.LongPauses)).toBe(VoiceAspect.Pauses);
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.MedianPitch)).toBe(VoiceAspect.Pitch);
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.PitchVariability)).toBe(VoiceAspect.Pitch);
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.VoicePeriodicity)).toBe(VoiceAspect.VoiceQuality);
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.HighFrequencyEnergyRatio)).toBe(VoiceAspect.VoiceQuality);
        });

        it('gives no aspect to the context measure or to a removed measure', () => {
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.TalkTime)).toBeNull();
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.RelativeIntensity)).toBeNull();
            expect(VoiceTabPresenter.getAspect(ProsodyMeasureKind.ResponseDelay)).toBeNull();
        });
    });
});

describe('voice reading values', () => {
    it('finds a change by its measure and tells whether any change exists', () => {
        const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;

        expect(reading.hasChanges()).toBe(true);
        expect(reading.findChange(ProsodyMeasureKind.MedianPitch)?.kind).toBe(ProsodyMeasureKind.MedianPitch);
        expect(reading.findChange(ProsodyMeasureKind.TalkTime)).toBeNull();
        expect(new ComparedVoiceView([], [], NO_HEADLINE, 8, 24, 0, []).hasChanges()).toBe(false);
    });

    it('counts the recent encounters out of the habit', () => {
        const reading = builder.getView(makeReport([makePitch(196)])) as ComparedVoiceView;

        expect(reading.changes[0].recentLabel).toBe(Ll.voiceTab.recentLabel({ count: 1, total: 3 }));
    });
});
