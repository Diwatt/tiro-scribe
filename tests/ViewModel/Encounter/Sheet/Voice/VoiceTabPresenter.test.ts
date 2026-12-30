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
    VoiceRegistryDistribution,
    RecentMark,
    ShiftDirection,
} from '@/Pipeline';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ComparedVoiceView';
import { NotComparableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/NotComparableVoiceView';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceSessionCurves } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceSessionCurves';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';

const builder = new VoiceTabPresenter();
const EMPTY_TRACK = new ProsodyTrack([], 0, 0);
const COMPARABLE = new HabitStatus(8, 24, true);
const NO_CURVES = new VoiceSessionCurves(EMPTY_TRACK, EMPTY_TRACK, EMPTY_TRACK, 0);

const makeReport = (
    measures: readonly ProsodyMeasure[],
    status: HabitStatus = COMPARABLE,
    signalToNoiseDb: number | null = 30,
    deviceModel = '',
    habitDeviceModel = '',
    talkTimePercent: number | null = null,
    voiceRegistries: VoiceRegistryDistribution | null = null,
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

describe('VoiceTabPresenter', () => {
    describe('build', () => {
        it('reads as unavailable without a report', () => {
            expect(builder.build(null).verdict).toBe(VoiceComparisonVerdict.Unavailable);
        });

        it('reads as unavailable when the report holds no measure', () => {
            expect(builder.build(makeReport([])).verdict).toBe(VoiceComparisonVerdict.Unavailable);
        });

        it('reads as processing while the encounter is in the pipeline without a usable report', () => {
            expect(builder.build(null, true).verdict).toBe(VoiceComparisonVerdict.Processing);
            expect(builder.build(makeReport([]), true).verdict).toBe(VoiceComparisonVerdict.Processing);
        });

        it('reads the verdict from the report once it holds measures, even while processing', () => {
            expect(builder.build(makeReport([makePitch(170)]), true).verdict).toBe(VoiceComparisonVerdict.Compared);
        });

        it('sets aside an encounter the pipeline marked as noisy', () => {
            const reading = builder.build(
                makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                    EncounterComparabilityIssue.NoisyRoom,
                ]),
            ) as NotComparableVoiceView;

            expect(reading.issues).toEqual([EncounterComparabilityIssue.NoisyRoom]);
        });

        it('sets aside an encounter whose noise floor could not be measured, without calling it noisy', () => {
            const reading = builder.build(
                makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                    EncounterComparabilityIssue.UnmeasurableNoiseFloor,
                ]),
            ) as NotComparableVoiceView;

            expect(reading).toBeInstanceOf(NotComparableVoiceView);
            expect(reading.issues).toEqual([EncounterComparabilityIssue.UnmeasurableNoiseFloor]);
            expect(reading.issues).not.toContain(EncounterComparabilityIssue.NoisyRoom);
        });

        it('compares an encounter the pipeline marked as comparable', () => {
            const reading = builder.build(makeReport([makePitch(170)], COMPARABLE, 12));

            expect(reading.verdict).toBe(VoiceComparisonVerdict.Compared);
        });

        it('sets aside an encounter the pipeline marked as recorded on another device', () => {
            const reading = builder.build(
                makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, null, [
                    EncounterComparabilityIssue.OtherDevice,
                ]),
            ) as NotComparableVoiceView;

            expect(reading.issues).toEqual([EncounterComparabilityIssue.OtherDevice]);
        });

        it('cumulates the comparability issues handed by the pipeline', () => {
            const reading = builder.build(
                makeReport([makePitch(170)], new HabitStatus(8, 24, false), 5, '', '', null, null, [
                    EncounterComparabilityIssue.NotEnoughSpeech,
                    EncounterComparabilityIssue.NoisyRoom,
                    EncounterComparabilityIssue.OtherDevice,
                ]),
            ) as NotComparableVoiceView;

            expect(reading.issues).toEqual([
                EncounterComparabilityIssue.NotEnoughSpeech,
                EncounterComparabilityIssue.NoisyRoom,
                EncounterComparabilityIssue.OtherDevice,
            ]);
        });

        it('sets aside an encounter without enough voiced coverage', () => {
            const reading = builder.build(
                makeReport([makePitch(170)], new HabitStatus(8, 24, false), 30, '', '', null, null, [
                    EncounterComparabilityIssue.NotEnoughSpeech,
                ]),
            );

            expect(reading).toBeInstanceOf(NotComparableVoiceView);
            expect((reading as NotComparableVoiceView).issues).toEqual([
                EncounterComparabilityIssue.NotEnoughSpeech,
            ]);
            expect((reading as NotComparableVoiceView).measures.map((measure) => measure.value)).toEqual([170]);
        });

        it('sets aside an encounter with less patient speech than the history floor', () => {
            const reading = builder.build(
                makeReport([makePitch(170)], new HabitStatus(8, 2, true), 30, '', '', null, null, [
                    EncounterComparabilityIssue.NotEnoughSpeech,
                ]),
            );

            expect(reading.verdict).toBe(VoiceComparisonVerdict.NotComparable);
        });

        it('reads as building while the habit has too few encounters', () => {
            const reading = builder.build(makeReport([makePitch(170)], new HabitStatus(3, 24, true)));

            expect(reading).toBeInstanceOf(BuildingVoiceView);
            expect((reading as BuildingVoiceView).nbComparableEncounters).toBe(3);
            expect((reading as BuildingVoiceView).nbRequiredEncounters).toBe(HabitStatus.REQUIRED_ENCOUNTERS);
            expect((reading as BuildingVoiceView).measures).toHaveLength(1);
        });

        it('lists every measured aspect as usual when nothing leaves the habit', () => {
            const reading = builder.build(
                makeReport([makePitch(170), makeInRange(ProsodyMeasureKind.TalkTime)]),
            ) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.usualAspects).toEqual([VoiceAspect.Pitch]);
            expect(reading.nbHabitEncounters).toBe(8);
            expect(reading.spokenMinutes).toBe(24);
            expect(reading.nbExcludedTurns).toBe(3);
        });

        it('turns an out-of-habit measure into a change with its usual value and figures', () => {
            const reading = builder.build(
                makeReport([makePitch(196, new MeasureTrend(MeasureTrendKind.Above, 3))]),
            ) as ComparedVoiceView;
            const change = reading.changes[0];

            expect(change.kind).toBe(ProsodyMeasureKind.MedianPitch);
            expect(change.aspect).toBe(VoiceAspect.Pitch);
            expect(change.direction).toBe(ShiftDirection.Up);
            expect(change.value).toBe(196);
            expect(change.usualValue).toBe(170);
            expect(change.habitLow).toBe(150);
            expect(change.habitHigh).toBe(190);
            expect(change.robustZScore).toBeCloseTo(5.2);
            expect(change.gapRatio).toBeCloseTo(1.3);
            expect(change.nbEncounters).toBe(3);
            expect(change.recent).toEqual([RecentMark.InRange, RecentMark.OutOfRange, RecentMark.Missing]);
            expect(reading.usualAspects).toEqual([]);
        });

        it('measures the gap of a downward change against the lower half of the band', () => {
            const reading = builder.build(makeReport([makePitch(120)])) as ComparedVoiceView;

            expect(reading.changes[0].direction).toBe(ShiftDirection.Down);
            expect(reading.changes[0].gapRatio).toBeCloseTo(2.5);
        });

        it('counts a change without trend as this encounter only', () => {
            const reading = builder.build(makeReport([makePitch(196)])) as ComparedVoiceView;

            expect(reading.changes[0].nbEncounters).toBe(1);
        });

        it('ranks the changes from the strongest gap', () => {
            const pauses = new ProsodyMeasure(
                ProsodyMeasureKind.LongPauses,
                4,
                new HabitRange(0, 2, 1, 0.3),
                [],
            );
            const reading = builder.build(makeReport([makePitch(196), pauses])) as ComparedVoiceView;

            expect(reading.changes.map((change) => change.kind)).toEqual([
                ProsodyMeasureKind.LongPauses,
                ProsodyMeasureKind.MedianPitch,
            ]);
        });

        it('keeps a measure without habit out of the changes', () => {
            const withoutHabit = new ProsodyMeasure(ProsodyMeasureKind.MedianPitch, 400, null, []);
            const reading = builder.build(makeReport([withoutHabit])) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.usualAspects).toEqual([VoiceAspect.Pitch]);
        });

        it('never turns a removed measure into a change, even far out of band', () => {
            const removed = new ProsodyMeasure(ProsodyMeasureKind.RelativeIntensity, 99, new HabitRange(-2, 2, 0, 1), []);
            const reading = builder.build(makeReport([makePitch(170), removed])) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.measures.map((measure) => measure.kind)).toEqual([ProsodyMeasureKind.MedianPitch]);
            expect(reading.usualAspects).toEqual([VoiceAspect.Pitch]);
        });

        it('keeps talk time as context only: never a change, never a usual aspect', () => {
            const outOfBandTalkTime = new ProsodyMeasure(ProsodyMeasureKind.TalkTime, 99, new HabitRange(40, 60, 50, 2), []);
            const reading = builder.build(
                makeReport([makePitch(170), outOfBandTalkTime], COMPARABLE, 30, '', '', 63),
            ) as ComparedVoiceView;

            expect(reading.changes).toHaveLength(0);
            expect(reading.usualAspects).toEqual([VoiceAspect.Pitch]);
            expect(reading.measures.map((measure) => measure.kind)).toEqual([
                ProsodyMeasureKind.MedianPitch,
                ProsodyMeasureKind.TalkTime,
            ]);
            expect(reading.measures[1].value).toBe(99);
            expect(reading.measures[1].aspect).toBeNull();
        });

        it('appends the talk-time context from the report when no measure carries it', () => {
            const reading = builder.build(makeReport([makePitch(170)], COMPARABLE, 30, '', '', 42)) as ComparedVoiceView;

            expect(reading.measures.map((measure) => measure.kind)).toEqual([
                ProsodyMeasureKind.MedianPitch,
                ProsodyMeasureKind.TalkTime,
            ]);
            expect(reading.measures[1].value).toBe(42);
            expect(reading.measures[1].aspect).toBeNull();
        });

        it('reads a gap as zero when the band has no width on its side', () => {
            const flat = new ProsodyMeasure(ProsodyMeasureKind.MedianPitch, 180, new HabitRange(160, 170, 170, 1), []);
            const reading = builder.build(makeReport([flat])) as ComparedVoiceView;

            expect(reading.changes[0].gapRatio).toBe(0);
            expect(reading.changes[0].level).toBe(VoiceGapLevel.Slight);
        });
    });

    it('hands the voice registries over in compared and building readings', () => {
        const distribution = new VoiceRegistryDistribution(60, 10, 10, 5, 15, 8, 1, 2, true);

        const compared = builder.build(
            makeReport([makePitch(170)], COMPARABLE, 30, '', '', null, distribution),
        ) as ComparedVoiceView;
        const building = builder.build(
            makeReport([makePitch(170)], new HabitStatus(3, 24, true), 30, '', '', null, distribution),
        ) as BuildingVoiceView;

        expect(compared.voiceRegistries).toBe(distribution);
        expect(building.voiceRegistries).toBe(distribution);
    });

    it('keeps every measured value, grouped by aspect in reading order', () => {
        const reading = builder.build(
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

    it('hands the encounter curves over, even to an encounter not compared', () => {
        const pitch = new ProsodyTrack([160, 172, 168], 100, 250);
        const report = new EncounterProsodyComparison(
            new HabitStatus(0, 24, false),
            [makePitch(170)],
            pitch,
            EMPTY_TRACK,
            EMPTY_TRACK,
            52,
            0,
            30,
            '',
            '',
            null,
            null,
            [EncounterComparabilityIssue.NotEnoughSpeech],
        );
        const reading = builder.build(report) as NotComparableVoiceView;

        expect(reading.curves.pitch).toBe(pitch);
        expect(reading.curves.durationMinutes).toBe(52);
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
    it('counts the encounters still missing before the habit', () => {
        expect(new BuildingVoiceView(3, 5, [], NO_CURVES).getNbMissing()).toBe(2);
        expect(new BuildingVoiceView(7, 5, [], NO_CURVES).getNbMissing()).toBe(0);
    });

    it('finds a change by its measure and tells whether any change exists', () => {
        const reading = builder.build(makeReport([makePitch(196)])) as ComparedVoiceView;

        expect(reading.hasChanges()).toBe(true);
        expect(reading.findChange(ProsodyMeasureKind.MedianPitch)?.value).toBe(196);
        expect(reading.findChange(ProsodyMeasureKind.TalkTime)).toBeNull();
        expect(new ComparedVoiceView([], [], 8, 24, 0, [], NO_CURVES).hasChanges()).toBe(false);
    });

    it('tells whether the encounter has any curve', () => {
        expect(NO_CURVES.isEmpty()).toBe(true);
        expect(new VoiceSessionCurves(new ProsodyTrack([1], 0, 2), EMPTY_TRACK, EMPTY_TRACK, 1).isEmpty()).toBe(false);
    });

    it('counts the recent encounters out of the habit', () => {
        const reading = builder.build(makeReport([makePitch(196)])) as ComparedVoiceView;

        expect(reading.changes[0].getNbRecentOut()).toBe(1);
    });
});
