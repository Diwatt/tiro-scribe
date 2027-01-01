import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import {
    type EncounterComparabilityIssue,
    type EncounterProsodyComparison,
    HabitStatus,
    type ProsodyMeasure,
    type ProsodyMeasureKind,
    ShiftDirection,
    type VoiceHistory,
} from '@/Pipeline';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import type { MeasureComparison } from '@/ViewModel/Voice/History/Value/MeasureComparison';
import { AspectCatalog } from './AspectCatalog';
import { ChangeRanker } from './ChangeRanker';
import { MeasureValueFormatter } from './MeasureValueFormatter';
import { MomentTimelineFormatter } from './MomentTimelineFormatter';
import { BuildingVoiceView } from './Value/BuildingVoiceView';
import { ChangeExplanationView } from './Value/ChangeExplanationView';
import { ComparedVoiceView } from './Value/ComparedVoiceView';
import { EarlierComparisonView } from './Value/EarlierComparisonView';
import { EarlierDifferenceView } from './Value/EarlierDifferenceView';
import { HabitBasis } from './Value/HabitBasis';
import { NotComparableVoiceView } from './Value/NotComparableVoiceView';
import { ProcessingVoiceView } from './Value/ProcessingVoiceView';
import { RecentMarkListView } from './Value/RecentMarkListView';
import { ShiftHeadingView } from './Value/ShiftHeadingView';
import { UnavailableVoiceView } from './Value/UnavailableVoiceView';
import { UnchangedAspectView } from './Value/UnchangedAspectView';
import type { VoiceAspect } from './Value/VoiceAspect';
import type { VoiceChange } from './Value/VoiceChange';
import { VoiceChangeView } from './Value/VoiceChangeView';
import type { VoiceComparisonView } from './Value/VoiceComparisonView';
import { BeforeAfterView } from './Value/BeforeAfterView';
import { VoiceGapView } from './Value/VoiceGapView';
import { VoiceHeadline } from './Value/VoiceHeadline';
import { VoiceIssueView } from './Value/VoiceIssueView';
import type { VoiceMeasureValue } from './Value/VoiceMeasureValue';
import { VoiceFormatter } from './VoiceFormatter';
import { VoiceTechnicalFormatter } from './VoiceTechnicalFormatter';

/**
 * VoiceTabPresenter - turns the encounter's prosody report into what the
 * Voice tab reads: a verdict, then the changes ranked by gap and the aspects
 * that stay usual, every word and figure ready to show.
 */
export class VoiceTabPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly earlierEncounterFormatter: EarlierEncounterFormatter,
        private readonly earlierValueComparator: EarlierValueComparator,
        private readonly changeRanker: ChangeRanker,
    ) {}

    public getView(
        report: EncounterProsodyComparison | null,
        history: VoiceHistory | null = null,
        isProcessing = false,
    ): VoiceComparisonView {
        if (report === null || report.measures.length === 0) {
            return isProcessing ? new ProcessingVoiceView() : new UnavailableVoiceView();
        }
        const Ll = this.localization.getLL();
        const locale = this.localization.getLocale();
        const values = MeasureValueFormatter.getValues(report.measures, report.session.talkTimePercent, Ll, locale);
        if (report.comparabilityIssues.length > 0) {
            return this.getNotComparableView(report, values, Ll);
        }
        if (!report.status.hasHabit()) {
            return this.getBuildingView(report, history, values, Ll, locale);
        }

        return this.getComparedView(report, values, Ll, locale);
    }

    private getAlikeAspectViews(
        comparisons: readonly MeasureComparison[],
        differences: readonly MeasureComparison[],
        Ll: TranslationFunctions,
    ): readonly UnchangedAspectView[] {
        return this.getQuietAspectViews(
            comparisons.map((comparison) => comparison.kind),
            new Set(differences.map((difference) => AspectCatalog.getAspect(difference.kind))),
            Ll,
        );
    }

    private getBuildingView(
        report: EncounterProsodyComparison,
        history: VoiceHistory | null,
        values: readonly VoiceMeasureValue[],
        Ll: TranslationFunctions,
        locale: string,
    ): BuildingVoiceView {
        const total = HabitStatus.REQUIRED_ENCOUNTERS;
        const progress = this.earlierEncounterFormatter.getHabitProgress(report.status);
        const setAside = history === null ? null : this.earlierEncounterFormatter.getSetAsideSentence(history);
        const comparisons = history === null ? [] : this.earlierValueComparator.compareAll(history);
        if (comparisons.length === 0) {
            return new BuildingVoiceView(
                progress,
                null,
                new VoiceHeadline(Ll.voiceTab.buildingTitle(), Ll.voiceTab.buildingFirstBody({ total }), false),
                new EarlierComparisonView([], []),
                values,
                setAside,
                report.session.voiceRegisterDistribution,
            );
        }
        const differences = this.earlierValueComparator.getDifferences(comparisons);
        const alikeAspects = this.getAlikeAspectViews(comparisons, differences, Ll);
        const footnotes = [
            differences.length > 0 ? Ll.voiceTab.footnoteEarlierFigures() : null,
            Ll.voiceTab.footnoteEarlierLevels({ total }),
            setAside,
        ];

        return new BuildingVoiceView(
            progress,
            Ll.voiceTab.earlierContext({ count: report.status.nbComparableEncounters }),
            VoiceFormatter.getEarlierHeadline(Ll, differences, alikeAspects.length > 0),
            new EarlierComparisonView(
                differences.map((difference) => this.getDifferenceView(difference, Ll, locale)),
                alikeAspects,
            ),
            values,
            footnotes.filter((footnote) => footnote !== null).join(' '),
            report.session.voiceRegisterDistribution,
        );
    }

    private getChangeView(
        change: VoiceChange,
        report: EncounterProsodyComparison,
        Ll: TranslationFunctions,
        locale: string,
    ): VoiceChangeView {
        const unit = VoiceFormatter.getUnit(Ll, change.kind);
        const usual = VoiceFormatter.formatValue(change.kind, change.habit.habitValue, locale);
        const value = VoiceFormatter.formatValue(change.kind, change.shift.value, locale);

        return new VoiceChangeView(
            new ShiftHeadingView(
                change.kind,
                VoiceFormatter.getTitle(Ll, change.kind, change.shift.direction),
                VoiceFormatter.getSince(Ll, change.nbEncounters),
            ),
            new BeforeAfterView(usual, value, unit),
            new VoiceGapView(change.shift.level, VoiceFormatter.getLevelName(Ll, change.shift.level)),
            new RecentMarkListView(
                change.recent,
                VoiceFormatter.getRecentSince(Ll, change.nbEncounters),
                Ll.voiceTab.recentLabel({ count: change.getNbRecentOut(), total: change.recent.length }),
            ),
            new ChangeExplanationView(
                VoiceFormatter.getDefinition(Ll, change.kind),
                Ll.voiceTab.detailToday({ value, usual, unit }),
                VoiceTechnicalFormatter.getRows(Ll, locale, change, report),
                MomentTimelineFormatter.getMoments(change.kind, report, Ll),
            ),
        );
    }

    private getComparedView(
        report: EncounterProsodyComparison,
        values: readonly VoiceMeasureValue[],
        Ll: TranslationFunctions,
        locale: string,
    ): ComparedVoiceView {
        const changes = this.changeRanker.getChanges(report.measures);

        return new ComparedVoiceView(
            changes.map((change) => this.getChangeView(change, report, Ll, locale)),
            this.getUsualAspectViews(report.measures, changes, Ll),
            VoiceFormatter.getHeadline(Ll, changes),
            new HabitBasis(report.status.nbComparableEncounters, report.status.spokenMinutes, report.nbExcludedTurns),
            values,
            report.session.voiceRegisterDistribution,
        );
    }

    private getDifferenceView(
        difference: MeasureComparison,
        Ll: TranslationFunctions,
        locale: string,
    ): EarlierDifferenceView {
        return new EarlierDifferenceView(
            difference.kind,
            VoiceFormatter.getTitle(Ll, difference.kind, difference.direction ?? ShiftDirection.Up),
            new BeforeAfterView(
                VoiceFormatter.formatValue(difference.kind, difference.habitValue, locale),
                VoiceFormatter.formatValue(difference.kind, difference.value, locale),
                VoiceFormatter.getUnit(Ll, difference.kind),
            ),
        );
    }

    /** The issues as one sentence, then why the encounter is not compared. */
    private getExplanation(issues: readonly VoiceIssueView[], Ll: TranslationFunctions): string {
        const reasons = issues.reduce(
            (sentence, issue) =>
                sentence === ''
                    ? issue.label
                    : Ll.voiceTab.issueJoined({ first: sentence, second: VoiceFormatter.lowerFirst(issue.label) }),
            '',
        );

        return `${reasons}. ${Ll.voiceTab.notComparableBody()}`;
    }

    private getIssueViews(
        issues: readonly EncounterComparabilityIssue[],
        Ll: TranslationFunctions,
    ): readonly VoiceIssueView[] {
        return issues.map((issue) => new VoiceIssueView(issue, VoiceFormatter.getIssue(Ll, issue)));
    }

    private getNotComparableView(
        report: EncounterProsodyComparison,
        values: readonly VoiceMeasureValue[],
        Ll: TranslationFunctions,
    ): NotComparableVoiceView {
        const issues = this.getIssueViews(report.comparabilityIssues, Ll);

        return new NotComparableVoiceView(
            issues,
            this.getExplanation(issues, Ll),
            values,
            report.session.voiceRegisterDistribution,
        );
    }

    /** The measured aspects that do not stand out, each with its first measure. */
    private getQuietAspectViews(
        kinds: readonly ProsodyMeasureKind[],
        loudAspects: ReadonlySet<VoiceAspect | null>,
        Ll: TranslationFunctions,
    ): readonly UnchangedAspectView[] {
        return AspectCatalog.ORDER.filter((aspect) => !loudAspects.has(aspect)).flatMap((aspect) => {
            const kind = kinds.find((candidate) => AspectCatalog.getAspect(candidate) === aspect);

            return kind === undefined
                ? []
                : [new UnchangedAspectView(aspect, VoiceFormatter.getAspectName(Ll, aspect), kind)];
        });
    }

    private getUsualAspectViews(
        measures: readonly ProsodyMeasure[],
        changes: readonly VoiceChange[],
        Ll: TranslationFunctions,
    ): readonly UnchangedAspectView[] {
        return this.getQuietAspectViews(
            measures.map((measure) => measure.kind),
            new Set(changes.map((change) => change.aspect)),
            Ll,
        );
    }
}

Container.register(
    VoiceTabPresenter,
    () =>
        new VoiceTabPresenter(
            Container.get(Localization),
            Container.get(EarlierEncounterFormatter),
            Container.get(EarlierValueComparator),
            Container.get(ChangeRanker),
        ),
);
