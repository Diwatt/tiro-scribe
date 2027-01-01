import type { Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { HabitStatus, type VoiceHistory, type VoiceHistoryValue } from '@/Pipeline';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';
import { HabitProgressView } from './Value/HabitProgressView';

/** EarlierEncounterFormatter - the encounters behind the voice screens in words: dates, habit progress, those set aside. */
export class EarlierEncounterFormatter {
    public constructor(private readonly localization: Localization) {}

    /** The date carries its year as soon as the encounters span more than one. */
    public getDate(date: Dayjs, points: readonly VoiceHistoryValue[]): string {
        const Ll = this.localization.getLL();
        const years = new Set(points.map((point) => point.date.local().year()));

        return date
            .local()
            .format(years.size > 1 ? Ll.patientList.dateFormatWithYear() : Ll.patientList.dateFormat());
    }

    public getHabitProgress(status: HabitStatus): HabitProgressView {
        const Ll = this.localization.getLL();
        const total = HabitStatus.REQUIRED_ENCOUNTERS;
        const current = status.nbComparableEncounters;
        const missing = status.getNbMissing();

        return new HabitProgressView(
            current,
            total,
            current === 1 ? Ll.voiceTab.buildingProgressOne({ total }) : Ll.voiceTab.buildingProgress({ current, total }),
            missing === 1 ? Ll.voiceTab.habitMissingOne() : Ll.voiceTab.habitMissingMany({ count: missing }),
        );
    }

    /** The encounters that do not count: how many, then the latest one's date and reason. */
    public getSetAsideSentence(history: VoiceHistory): string | null {
        const Ll = this.localization.getLL();
        const [series] = history.series.values();
        const points = series?.points ?? [];
        const excludedPoints = points.filter((point) => point.isExcluded);
        const latest = excludedPoints[excludedPoints.length - 1];
        if (latest === undefined || latest.exclusionReason === null) {
            return null;
        }
        const date = this.getDate(latest.date, points);
        const reason = VoiceFormatter.lowerFirst(VoiceFormatter.getIssue(Ll, latest.exclusionReason));

        return excludedPoints.length === 1
            ? Ll.voiceTab.setAsideOne({ date, reason })
            : Ll.voiceTab.setAsideMany({ count: excludedPoints.length, date, reason });
    }
}

Container.register(EarlierEncounterFormatter, () => new EarlierEncounterFormatter(Container.get(Localization)));
