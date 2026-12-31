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
import { DecimalLabel } from '@/Localization';
import { NamedPatient } from '@/Entity';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';

dayjs.extend(utc);

const localization = new Localization();
const patientFormatter = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const display = new VoiceHistoryPresenter(localization, patientFormatter);
const SUBJECT = new NamedPatient('patient-2', 'Subject 2');
const LL = localization.getLL();
const locale = localization.getLocale();

const dateOf = (iso: string): dayjs.Dayjs => dayjs.utc(iso);
const dateLabelOf = (iso: string): string =>
    dateOf(iso).local().format(LL.patientList.dateFormat());

const pointOf = (
    encounterId: string,
    iso: string,
    value: number | null,
    options: {
        isExcluded?: boolean;
        exclusionReason?: EncounterComparabilityIssue | null;
        isCurrentEncounter?: boolean;
    } = {},
): VoiceHistoryPoint =>
    new VoiceHistoryPoint(
        encounterId,
        dateOf(iso),
        value,
        options.isExcluded ?? false,
        options.exclusionReason ?? null,
        options.isCurrentEncounter ?? false,
    );

const historyOf = (
    series: readonly VoiceHistorySeries[],
    status = new HabitStatus(5, 30, true),
): VoiceHistory =>
    new VoiceHistory(new Map(series.map((entry) => [entry.kind, entry])), status, 'enc-current');

describe('VoiceHistoryPresenter', () => {
    it('builds the heading, subtitle and headline from the history', () => {
        const points = [
            pointOf('enc-1', '2026-09-02T10:00:00Z', 154),
            pointOf('enc-2', '2026-09-09T10:00:00Z', 186, { isCurrentEncounter: true }),
        ];
        const history = historyOf([
            new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, points, new VoiceHistoryBand(150, 170)),
        ]);

        const view = display.getView(SUBJECT, history);

        expect(view.title).toBe('Subject 2');
        expect(view.subtitle).toBe(
            LL.voiceHistory.sessionsSinceMany({ count: 2, date: dateLabelOf('2026-09-02T10:00:00Z') }),
        );
        expect(view.headlineContext).toBe(LL.voiceHistory.headlineContext());
        expect(view.headline).toBe(LL.voiceHistory.headlineChangeOne());
        expect(view.headlineDetail).toBe(LL.voiceHistory.headlineDetail());
        expect(view.hasHabit).toBe(true);
        expect(view.missingHabitLabel).toBeNull();
        expect(view.bandNote).toBe(LL.voiceHistory.bandNote());
    });

    it('formats values, units, habit range and dates of each point', () => {
        const points = [
            pointOf('enc-1', '2026-09-02T10:00:00Z', 154),
            pointOf('enc-2', '2026-09-09T10:00:00Z', 186, { isCurrentEncounter: true }),
        ];
        const history = historyOf([
            new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, points, new VoiceHistoryBand(150, 170)),
        ]);

        const measure = display.getView(SUBJECT, history).getMeasure(ProsodyMeasureKind.MedianPitch);

        expect(measure?.name).toBe(LL.voiceTab.nameMedianPitch());
        expect(measure?.unit).toBe(LL.voiceTab.unitHertz());
        expect(measure?.points[0]?.valueLabel).toBe(
            `${DecimalLabel.format(154, locale, 0)} ${LL.voiceTab.unitHertz()}`,
        );
        expect(measure?.points[0]?.dateLabel).toBe(dateLabelOf('2026-09-02T10:00:00Z'));
        expect(measure?.points[1]?.isCurrentEncounter).toBe(true);
        expect(measure?.points[1]?.isOutOfHabit).toBe(true);
        expect(measure?.habitRangeLabel).toBe(
            LL.voiceHistory.habitRange({
                low: DecimalLabel.format(150, locale, 0),
                high: DecimalLabel.format(170, locale, 0),
                unit: LL.voiceTab.unitHertz(),
            }),
        );
        expect(measure?.latestLabel).toBe(`${DecimalLabel.format(186, locale, 0)} ${LL.voiceTab.unitHertz()}`);
        expect(measure?.hasChange()).toBe(true);
        expect(measure?.getLatestComparablePoint()?.encounterId).toBe('enc-2');
        expect(measure?.getPlottedPoints()).toHaveLength(2);
    });

    it('gives the chart axis the habit middle when the habit exists, otherwise the values middle', () => {
        const withHabit = historyOf([
            new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], new VoiceHistoryBand(150, 170)),
        ]);
        const withoutHabit = historyOf([new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], null)]);

        expect(
            display.getView(SUBJECT, withHabit).getMeasure(ProsodyMeasureKind.MedianPitch)?.getAxisValue(140, 180),
        ).toBe(160);
        expect(
            display
                .getView(SUBJECT, withoutHabit)
                .getMeasure(ProsodyMeasureKind.MedianPitch)?.getAxisValue(100, 140),
        ).toBe(120);
    });

    it('keeps an excluded point out of the habit verdict and explains why', () => {
        const points = [
            pointOf('enc-1', '2026-09-02T10:00:00Z', 154),
            pointOf('enc-2', '2026-09-09T10:00:00Z', 186, {
                isExcluded: true,
                exclusionReason: EncounterComparabilityIssue.NoisyRoom,
                isCurrentEncounter: true,
            }),
        ];
        const history = historyOf([
            new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, points, new VoiceHistoryBand(150, 170)),
        ]);

        const measure = display.getView(SUBJECT, history).getMeasure(ProsodyMeasureKind.MedianPitch);

        expect(measure?.points[1]?.isOutOfHabit).toBe(false);
        expect(measure?.points[1]?.isExcluded).toBe(true);
        expect(measure?.points[1]?.exclusionReasonLabel).toBe(LL.voiceTab.issueNoisyRoom());
        expect(measure?.getExcludedPoints().map((point) => point.encounterId)).toEqual(['enc-2']);
        expect(measure?.getLatestComparablePoint()?.encounterId).toBe('enc-1');
        expect(measure?.hasChange()).toBe(false);
    });

    it('rings the encounter the screen was opened from, and none from the subject sheet', () => {
        const point = pointOf('enc-1', '2026-09-02T10:00:00Z', 154, { isCurrentEncounter: true });
        const history = historyOf([new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [point], null)]);

        expect(display.getView(SUBJECT, history).measures[0].points[0].isCurrentEncounter).toBe(true);
        expect(display.getView(SUBJECT, history, false).measures[0].points[0].isCurrentEncounter).toBe(false);
    });

    it('orders the measures in the display order regardless of the series order', () => {
        const history = historyOf([
            new VoiceHistorySeries(ProsodyMeasureKind.LongPauses, [], null),
            new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], null),
            new VoiceHistorySeries(ProsodyMeasureKind.ArticulationRate, [], null),
        ]);

        const view = display.getView(SUBJECT, history);

        expect(view.measures.map((measure) => measure.kind)).toEqual([
            ProsodyMeasureKind.MedianPitch,
            ProsodyMeasureKind.LongPauses,
            ProsodyMeasureKind.ArticulationRate,
        ]);
        expect(view.getNbMeasures()).toBe(3);
        expect(view.getMeasure(ProsodyMeasureKind.VoicePeriodicity)).toBeNull();
    });

    it('reports the stable voice once the habit is armed without any change', () => {
        const history = historyOf(
            [
                new VoiceHistorySeries(
                    ProsodyMeasureKind.MedianPitch,
                    [pointOf('enc-1', '2026-09-02T10:00:00Z', 160, { isCurrentEncounter: true })],
                    new VoiceHistoryBand(150, 170),
                ),
            ],
            new HabitStatus(5, 30, true),
        );

        const view = display.getView(SUBJECT, history);

        expect(view.headline).toBe(LL.voiceHistory.headlineStable());
        expect(view.getMeasure(ProsodyMeasureKind.MedianPitch)?.hasChange()).toBe(false);
    });

    it('reports the building habit and the missing count before the habit arms', () => {
        const history = historyOf(
            [
                new VoiceHistorySeries(
                    ProsodyMeasureKind.MedianPitch,
                    [pointOf('enc-1', '2026-09-02T10:00:00Z', 160, { isCurrentEncounter: true })],
                    null,
                ),
            ],
            new HabitStatus(2, 30, true),
        );

        const view = display.getView(SUBJECT, history);

        expect(view.hasHabit).toBe(false);
        expect(view.headline).toBe(LL.voiceHistory.headlineBuilding());
        expect(view.missingHabitLabel).toBe(LL.voiceHistory.missingHabitMany({ count: 3 }));
        expect(view.getMeasure(ProsodyMeasureKind.MedianPitch)?.hasHabit()).toBe(false);
    });

    it('uses the habit bounds themselves when the habit sits off the value range', () => {
        const history = historyOf([
            new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], new VoiceHistoryBand(150, 170)),
        ]);

        expect(
            display.getView(SUBJECT, history).getMeasure(ProsodyMeasureKind.MedianPitch)?.getAxisValue(0, 10),
        ).toBe(160);
    });

    it('uses the singular missing wording when one comparable encounter lacks', () => {
        const history = historyOf([], new HabitStatus(4, 30, true));

        const view = display.getView(SUBJECT, history);

        expect(view.missingHabitLabel).toBe(LL.voiceHistory.missingHabitOne());
    });

    it('shows the empty state without any session', () => {
        const history = historyOf(
            [new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], null)],
            new HabitStatus(0, 0, false),
        );

        const view = display.getView(SUBJECT, history);

        expect(view.measures).toHaveLength(1);
        expect(view.measures[0]?.points).toEqual([]);
        expect(view.measures[0]?.latestLabel).toBe('—');
        expect(view.measures[0]?.firstDateLabel).toBe('');
        expect(view.measures[0]?.lastDateLabel).toBe('');
        expect(view.missingHabitLabel).toBe(LL.voiceHistory.missingHabitMany({ count: 5 }));
    });

    it('uses the no-session subtitle and detail without any encounter', () => {
        const history = historyOf([], new HabitStatus(0, 0, false));

        const view = display.getView(SUBJECT, history);

        expect(view.subtitle).toBe(LL.voiceHistory.noSessions());
        expect(view.headlineDetail).toBe(LL.voiceHistory.noSessions());
        expect(view.headline).toBe(LL.voiceHistory.headlineBuilding());
    });

    it('reads the selected measure when it exists, the first one otherwise, and none without measures', () => {
        const history = historyOf([
            new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], null),
            new VoiceHistorySeries(ProsodyMeasureKind.LongPauses, [], null),
        ]);
        const view = display.getView(SUBJECT, history);

        expect(view.getActiveMeasure(ProsodyMeasureKind.LongPauses)?.kind).toBe(ProsodyMeasureKind.LongPauses);
        expect(view.getActiveMeasure(ProsodyMeasureKind.ArticulationRate)?.kind).toBe(ProsodyMeasureKind.MedianPitch);
        expect(display.getView(SUBJECT, historyOf([])).getActiveMeasure(ProsodyMeasureKind.MedianPitch)).toBeNull();
    });

    it('reports sessions only once a measure carries a point', () => {
        const withPoint = historyOf([
            new VoiceHistorySeries(
                ProsodyMeasureKind.MedianPitch,
                [pointOf('enc-1', '2026-09-02T10:00:00Z', 160)],
                null,
            ),
        ]);
        const empty = historyOf([new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], null)]);

        expect(display.getView(SUBJECT, withPoint).hasSessions()).toBe(true);
        expect(display.getView(SUBJECT, empty).hasSessions()).toBe(false);
    });

    it('uses the singular subtitle for a single encounter', () => {
        const history = historyOf([
            new VoiceHistorySeries(
                ProsodyMeasureKind.MedianPitch,
                [pointOf('enc-1', '2026-09-02T10:00:00Z', 160, { isCurrentEncounter: true })],
                null,
            ),
        ]);

        const view = display.getView(SUBJECT, history);

        expect(view.subtitle).toBe(
            LL.voiceHistory.sessionsSinceOne({ date: dateLabelOf('2026-09-02T10:00:00Z') }),
        );
    });
});
