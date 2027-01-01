import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Localization } from '@/Localization';
import {
    EncounterComparabilityIssue,
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryPoint,
    VoiceHistorySeries,
} from '@/Pipeline';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';

dayjs.extend(utc);

const localization = new Localization();
const Ll = localization.getLL();
const formatter = new EarlierEncounterFormatter(localization);

const pointOf = (iso: string, exclusionReason: EncounterComparabilityIssue | null = null): VoiceHistoryPoint =>
    new VoiceHistoryPoint(iso, dayjs.utc(`${iso}T12:00:00Z`), 150, exclusionReason !== null, exclusionReason, false);

const historyOf = (points: readonly VoiceHistoryPoint[]): VoiceHistory =>
    new VoiceHistory(
        new Map([[ProsodyMeasureKind.MedianPitch, new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, points, null)]]),
        new HabitStatus(1, 24, true),
        'current',
    );

const reasonOf = (issue: EncounterComparabilityIssue): string =>
    VoiceFormatter.lowerFirst(VoiceFormatter.getIssue(Ll, issue));

describe('EarlierEncounterFormatter', () => {
    describe('getDate', () => {
        it('leaves the year out within one calendar year', () => {
            const points = [pointOf('2026-09-02'), pointOf('2026-12-09')];

            expect(formatter.getDate(points[0].date, points)).toBe(
                points[0].date.local().format(Ll.patientList.dateFormat()),
            );
        });

        it('adds the year once the encounters span several', () => {
            const points = [pointOf('2026-09-02'), pointOf('2027-01-15')];

            expect(formatter.getDate(points[0].date, points)).toContain('2026');
        });
    });

    describe('getHabitProgress', () => {
        it('words one counted encounter and several missing ones', () => {
            const progress = formatter.getHabitProgress(new HabitStatus(1, 24, true));

            expect(progress.nbComparableEncounters).toBe(1);
            expect(progress.nbRequiredEncounters).toBe(HabitStatus.REQUIRED_ENCOUNTERS);
            expect(progress.progressLabel).toBe(Ll.voiceTab.buildingProgressOne({ total: 5 }));
            expect(progress.missingLabel).toBe(Ll.voiceTab.habitMissingMany({ count: 4 }));
        });

        it('words several counted encounters and the last missing one', () => {
            const progress = formatter.getHabitProgress(new HabitStatus(4, 24, true));

            expect(progress.progressLabel).toBe(Ll.voiceTab.buildingProgress({ current: 4, total: 5 }));
            expect(progress.missingLabel).toBe(Ll.voiceTab.habitMissingOne());
        });
    });

    describe('getSetAsideSentence', () => {
        it('returns nothing when every encounter counts, or without any encounter', () => {
            expect(formatter.getSetAsideSentence(historyOf([pointOf('2026-09-02')]))).toBeNull();
            expect(
                formatter.getSetAsideSentence(new VoiceHistory(new Map(), new HabitStatus(0, 0, false), '')),
            ).toBeNull();
        });

        it('names the only set-aside encounter with its reason', () => {
            const noisy = pointOf('2026-09-28', EncounterComparabilityIssue.NoisyRoom);
            const points = [pointOf('2026-09-02'), noisy];

            expect(formatter.getSetAsideSentence(historyOf(points))).toBe(
                Ll.voiceTab.setAsideOne({
                    date: formatter.getDate(noisy.date, points),
                    reason: reasonOf(EncounterComparabilityIssue.NoisyRoom),
                }),
            );
        });

        it('counts several and details the latest', () => {
            const latest = pointOf('2026-10-05', EncounterComparabilityIssue.NotEnoughSpeech);
            const points = [pointOf('2026-09-28', EncounterComparabilityIssue.NoisyRoom), latest];

            expect(formatter.getSetAsideSentence(historyOf(points))).toBe(
                Ll.voiceTab.setAsideMany({
                    count: 2,
                    date: formatter.getDate(latest.date, points),
                    reason: reasonOf(EncounterComparabilityIssue.NotEnoughSpeech),
                }),
            );
        });
    });
});
