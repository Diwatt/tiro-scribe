import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { NamedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterComparabilityIssue,
    HabitRange,
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryValue,
    VoiceHistorySeries,
} from '@/Pipeline';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import { VoiceHistoryTone } from '@/ViewModel/Voice/History/Value/VoiceHistoryTone';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const earlierFormatter = new EarlierEncounterFormatter(localization);
const presenter = new VoiceHistoryPresenter(
    localization,
    new PatientFormatter(localization, new EncounterHeadingFormatter(localization)),
    earlierFormatter,
    new EarlierValueComparator(),
);
const PATIENT = new NamedPatient('patient-2', 'Subject 2');
const PITCH = ProsodyMeasureKind.MedianPitch;
const VARIABILITY = ProsodyMeasureKind.PitchVariability;
const RATE = ProsodyMeasureKind.ArticulationRate;
const PAUSES = ProsodyMeasureKind.LongPauses;
const LEARNING = new HabitStatus(4, 30, true);
const KNOWN = new HabitStatus(5, 30, true);
const BAND = new HabitRange(100, 120, 110, 2.7);

/** One point a week from 2 September, the last one being the read encounter. */
const seriesOf = (
    kind: ProsodyMeasureKind,
    values: readonly (number | null)[],
    band: HabitRange | null = null,
    excludedIndexes: readonly number[] = [],
): VoiceHistorySeries =>
    new VoiceHistorySeries(
        kind,
        values.map((value, index) => {
            const isExcluded = excludedIndexes.includes(index);

            return new VoiceHistoryValue(
                `enc-${index + 1}`,
                dayjs.utc('2026-09-02T10:00:00Z').add(index * 7, 'day'),
                value,
                isExcluded,
                isExcluded ? EncounterComparabilityIssue.NoisyRoom : null,
                index === values.length - 1,
            );
        }),
        band,
    );

const historyOf = (series: readonly VoiceHistorySeries[], status: HabitStatus): VoiceHistory =>
    new VoiceHistory(new Map(series.map((entry) => [entry.kind, entry])), status, 'enc-current');

const viewOf = (series: readonly VoiceHistorySeries[], status: HabitStatus, isFromEncounter = true) =>
    presenter.getView(PATIENT, historyOf(series, status), isFromEncounter);

describe('VoiceHistoryPresenter', () => {
    describe('heading', () => {
        it('names the subject and counts the encounters since the first', () => {
            const many = viewOf([seriesOf(PITCH, [104, 106])], LEARNING);
            const one = viewOf([seriesOf(PITCH, [104])], LEARNING);
            const date = many.timeline.firstDateLabel;

            expect(many.heading.title).toBe('Subject 2');
            expect(many.heading.subtitle).toBe(LL.voiceHistory.sessionsSinceMany({ count: 2, date }));
            expect(one.heading.subtitle).toBe(LL.voiceHistory.sessionsSinceOne({ date }));
        });

        it('dates the read encounter, or calls it the latest from the subject sheet', () => {
            const series = [seriesOf(PITCH, [104, 106])];
            const view = viewOf(series, LEARNING);

            expect(view.heading.context).toBe(LL.voiceHistory.contextDate({ date: view.timeline.lastDateLabel }));
            expect(viewOf(series, LEARNING, false).heading.context).toBe(LL.voiceHistory.contextLatest());
        });

        it('has nothing to show without any encounter', () => {
            const view = viewOf([], new HabitStatus(0, 0, false));

            expect(view.heading.subtitle).toBe(LL.voiceHistory.noSessions());
            expect(view.hasSessions()).toBe(false);
            expect(view.aspects).toEqual([]);
            expect(view.timeline.firstDateLabel).toBe('');
            expect(view.timeline.lastDateLabel).toBe('');
            expect(view.footnote).toBeNull();
        });
    });

    describe('before the habit', () => {
        it('names one difference with the earlier encounters, to confirm', () => {
            const view = viewOf(
                [
                    seriesOf(PITCH, [104, 106, 108, 110, 119]),
                    seriesOf(RATE, [4, 4.2, 4.4, 4.6, 4.3]),
                    seriesOf(PAUSES, [0, 0, 0, 0, 0]),
                ],
                LEARNING,
            );

            expect(view.headline.title).toBe(
                LL.voiceHistory.headlineEarlierOne({ first: LL.voiceTab.headlineMedianPitchUp(), count: 4 }),
            );
            expect(view.headline.detail).toBe(LL.voiceTab.earlierRest());
            expect(view.progress).toEqual(earlierFormatter.getHabitProgress(LEARNING));
            expect(view.aspects.map((aspect) => aspect.status)).toEqual([
                LL.voiceHistory.statusDifferent({ change: LL.voiceTab.titleMedianPitchUp() }),
                LL.voiceHistory.statusAlike(),
                LL.voiceHistory.statusAlikeNone(),
            ]);
            expect(view.aspects.map((aspect) => aspect.tone)).toEqual([
                VoiceHistoryTone.Different,
                VoiceHistoryTone.Usual,
                VoiceHistoryTone.Usual,
            ]);
            expect(view.aspects[0].figureLabel).toBe(`107 → 119 ${LL.voiceTab.unitHertz()}`);
            expect(view.aspects[1].figureLabel).toBeNull();
            expect(view.timeline.dots.map((dot) => dot.tone)).toEqual([
                VoiceHistoryTone.Usual,
                VoiceHistoryTone.Usual,
                VoiceHistoryTone.Usual,
                VoiceHistoryTone.Usual,
                VoiceHistoryTone.Different,
            ]);
            expect(view.timeline.usualLabel).toBe(LL.voiceHistory.legendEarlier());
            expect(view.footnote).toBe(LL.voiceHistory.bandPending({ total: 5 }));
        });

        it('names two differences together, and counts the rest beyond', () => {
            const pitch = seriesOf(PITCH, [104, 106, 108, 110, 119]);
            const pauses = seriesOf(PAUSES, [1, 1.1, 1.2, 1.3, 0.2]);
            const rate = seriesOf(RATE, [4, 4.2, 4.4, 4.6, 6]);
            const two = viewOf([pitch, pauses], LEARNING);
            const three = viewOf([pitch, pauses, rate], LEARNING);

            expect(two.headline.title.toLowerCase()).toContain(LL.voiceTab.headlineMedianPitchUp().toLowerCase());
            expect(two.headline.title.toLowerCase()).toContain(LL.voiceTab.headlineLongPausesDown().toLowerCase());
            expect(two.headline.detail).toBeNull();
            expect(three.headline.detail).toBe(LL.voiceTab.earlierMoreMany({ count: 2 }));
        });

        it('says the voice matches the earlier encounters when nothing differs', () => {
            const view = viewOf([seriesOf(PITCH, [104, 106, 108, 110, 107])], LEARNING);

            expect(view.headline.title).toBe(LL.voiceTab.earlierStableTitle());
            expect(view.headline.isStable).toBe(true);
        });

        it('does not call an aspect that was not compared close to the earlier ones', () => {
            const view = viewOf(
                [seriesOf(PITCH, [104, 106, 108, 110, 119]), seriesOf(RATE, [null, null, null, 4, 4.3])],
                LEARNING,
            );

            expect(view.headline.detail).toBeNull();
            expect(view.findAspect(VoiceAspect.Pace)?.status).toBe(LL.voiceHistory.statusNotCompared());
        });

        it('compares nothing under three earlier encounters', () => {
            const view = viewOf([seriesOf(PITCH, [104, 106, 119])], new HabitStatus(2, 30, true));

            expect(view.headline.title).toBe(LL.voiceTab.buildingTitle());
            expect(view.headline.detail).toBe(LL.voiceTab.buildingFirstBody({ total: 5 }));
            expect(view.aspects[0].status).toBe(LL.voiceHistory.statusNotCompared());
            expect(view.timeline.usualLabel).toBe(LL.voiceHistory.legendEncounter());
        });

        it('names the set-aside encounter and draws it apart', () => {
            const series = seriesOf(PITCH, [104, 300, 106, 108, 110, 119], null, [1]);
            const view = viewOf([series], LEARNING);

            expect(view.timeline.dots[1].tone).toBe(VoiceHistoryTone.Excluded);
            expect(view.timeline.accessibilityLabel).toBe(
                LL.voiceHistory.timelineLabel({ count: 6, changed: 1, excluded: 1 }),
            );
            expect(view.footnote).toContain(
                earlierFormatter.getSetAsideSentence(historyOf([series], LEARNING)) as string,
            );
        });
    });

    describe('set-aside read encounter', () => {
        it('says why it is not compared, without progress nor comparison', () => {
            const series = seriesOf(PITCH, [104, 106, 108, 110, 190], null, [4]);
            const view = viewOf([series], new HabitStatus(0, 30, true));

            expect(view.headline.title).toBe(LL.voiceTab.notComparableTitle());
            expect(view.headline.detail).toContain(LL.voiceTab.issueNoisyRoom());
            expect(view.progress).toBeNull();
            expect(view.aspects[0].status).toBe(LL.voiceHistory.statusSetAside());
            expect(view.footnote).toBe(
                earlierFormatter.getSetAsideSentence(historyOf([series], new HabitStatus(0, 30, true))),
            );
        });
    });

    describe('with a habit', () => {
        it('names each change and how long it lasts', () => {
            const view = viewOf(
                [
                    seriesOf(PITCH, [104, 106, 108, 125, 126, 130], BAND),
                    seriesOf(RATE, [4, 4.2, 4.4, 4.6, 4.3, 4.4], new HabitRange(3, 6, 4.5, 0.4)),
                ],
                KNOWN,
            );
            const change = LL.voiceHistory.clauseSinceMany({ change: LL.voiceTab.titleMedianPitchUp(), count: 3 });

            expect(view.headline.title).toBe(LL.voiceTab.headlineOne({ first: change }));
            expect(view.headline.detail).toBe(LL.voiceTab.restUsual());
            expect(view.progress).toBeNull();
            expect(view.aspects[0].tone).toBe(VoiceHistoryTone.Changed);
            expect(view.aspects[0].status).toBe(
                LL.voiceHistory.statusChanged({
                    change: LL.voiceTab.titleMedianPitchUp(),
                    since: LL.voiceTab.sinceMany({ count: 3 }),
                }),
            );
            expect(view.aspects[1].status).toBe(LL.voiceHistory.statusUsual());
            expect(view.timeline.dots.filter((dot) => dot.tone === VoiceHistoryTone.Changed)).toHaveLength(3);
            expect(view.timeline.usualLabel).toBe(LL.voiceHistory.legendUsual());
            expect(view.footnote).toBe(LL.voiceHistory.bandNote());
        });

        it('leaves the duration out for a single encounter, names two changes, counts more', () => {
            const pitch = seriesOf(PITCH, [104, 106, 108, 109, 110, 130], BAND);
            const pauses = seriesOf(PAUSES, [1, 1, 1.1, 1.2, 1, 3], new HabitRange(0.5, 1.5, 1, 0.135));
            const rate = seriesOf(RATE, [4, 4.2, 4.4, 4.6, 4.3, 9], new HabitRange(3, 6, 4.5, 0.4));

            expect(viewOf([pitch], KNOWN).headline.title).toBe(
                LL.voiceTab.headlineOne({ first: LL.voiceTab.titleMedianPitchUp() }),
            );
            expect(viewOf([pitch, pauses], KNOWN).headline.title.toLowerCase()).toContain(
                LL.voiceTab.titleMedianPitchUp().toLowerCase(),
            );
            expect(viewOf([pitch, pauses], KNOWN).headline.detail).toBeNull();
            expect(viewOf([pitch, pauses, rate], KNOWN).headline.detail).toBe(
                LL.voiceTab.headlineMoreMany({ count: 2 }),
            );
        });

        it('reports the stable voice without any change', () => {
            const view = viewOf([seriesOf(PITCH, [104, 106, 108, 109, 110, 112], BAND)], KNOWN);

            expect(view.headline.title).toBe(LL.voiceHistory.headlineStable());
        });
    });

    describe('measures', () => {
        it('gives each point its value, date and tone, and the measure its band', () => {
            const measure = viewOf(
                [seriesOf(PITCH, [104, null, 108, 109, 110, 130], BAND)],
                KNOWN,
            ).getMeasure(PITCH);

            expect(measure?.name).toBe(LL.voiceTab.nameMedianPitch());
            expect(measure?.definition).toBe(LL.voiceTab.definitionMedianPitch());
            expect(measure?.points[0].valueLabel).toBe(`104 ${LL.voiceTab.unitHertz()}`);
            expect(measure?.points[1].valueLabel).toBe('—');
            expect(measure?.points[5].tone).toBe(VoiceHistoryTone.Changed);
            expect(measure?.habit.rangeLabel).toBe(
                LL.voiceHistory.habitRange({ low: '100', high: '120', unit: LL.voiceTab.unitHertz() }),
            );
            expect(measure?.hasHabit()).toBe(true);
            expect(measure?.getAxisValue(0, 10)).toBe(110);
            expect(measure?.getPlottedPoints()).toHaveLength(5);
        });

        it('keeps a set-aside point out of the comparable ones, with its reason', () => {
            const measure = viewOf([seriesOf(PITCH, [104, 190, 108], null, [1])], LEARNING).getMeasure(PITCH);

            expect(measure?.points[1].exclusionReasonLabel).toBe(LL.voiceTab.issueNoisyRoom());
            expect(measure?.getComparablePoints()).toHaveLength(2);
            expect(measure?.hasHabit()).toBe(false);
            expect(measure?.getAxisValue(100, 140)).toBe(120);
        });

        it('rings the encounter the screen was opened from, and none from the subject sheet', () => {
            const series = [seriesOf(PITCH, [104])];

            expect(viewOf(series, LEARNING).getMeasure(PITCH)?.points[0].isCurrentEncounter).toBe(true);
            expect(viewOf(series, LEARNING, false).getMeasure(PITCH)?.points[0].isCurrentEncounter).toBe(false);
        });

        it('groups the measures by aspect and draws the one that differs', () => {
            const view = viewOf(
                [
                    seriesOf(PAUSES, [1, 1, 1, 1, 1]),
                    seriesOf(VARIABILITY, [2, 2.1, 2.2, 2.3, 4]),
                    seriesOf(PITCH, [104, 106, 108, 110, 107]),
                ],
                LEARNING,
            );

            expect(view.aspects.map((aspect) => aspect.aspect)).toEqual([VoiceAspect.Pitch, VoiceAspect.Pauses]);
            expect(view.aspects[0].measures.map((measure) => measure.kind)).toEqual([PITCH, VARIABILITY]);
            expect(view.aspects[0].shownMeasure.kind).toBe(VARIABILITY);
            expect(view.aspects[0].hasMeasure(PAUSES)).toBe(false);
            expect(view.findAspectByMeasure(VARIABILITY)).toBe(view.aspects[0]);
            expect(view.findAspect(VoiceAspect.VoiceQuality)).toBeNull();
            expect(view.getMeasure(RATE)).toBeNull();
        });

        it('says when an aspect was never measured', () => {
            const view = viewOf([seriesOf(PITCH, [null, null])], LEARNING);

            expect(view.aspects[0].status).toBe(LL.voiceHistory.statusNotMeasured());
        });
    });

    it('words the load failure', () => {
        expect(presenter.getFailureMessage()).toBe(LL.voiceHistory.loadFailed());
    });
});
