import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';
import { TimecodeFormatter } from '@/ViewModel/Wording/TimecodeFormatter';
import { DraftPresenter } from './DraftPresenter';
import { ComparisonKind } from './Value/ComparisonKind';
import type { ComparisonResult } from './Value/ComparisonResult';
import { ComparisonResultView } from './Value/ComparisonResultView';
import { ComparisonStatusView } from './Value/ComparisonStatusView';
import type { ComparisonView } from './Value/ComparisonView';
import type { LoadedDraft } from './Value/LoadedDraft';
import { MatchedNoteView } from './Value/MatchedNoteView';
import { SaidPassageView } from './Value/SaidPassageView';

/** ComparisonPresenter - words the comparison as differences, never as something forgotten or missed. */
export class ComparisonPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly draftPresenter: DraftPresenter,
        private readonly sampleContent: SampleContent,
    ) {}

    public getFailedView(loaded: LoadedDraft): ComparisonStatusView {
        const Ll = this.localization.getLL();

        return new ComparisonStatusView(
            ComparisonKind.Failed,
            this.draftPresenter.getSubtitle(loaded),
            Ll.noteComparison.failedTitle(),
            Ll.noteComparison.failedBody(),
            Ll.shell.retry(),
            this.sampleContent.isShown(),
        );
    }

    public getFailureMessage(): string {
        return this.draftPresenter.getFailureMessage();
    }

    public getResultView(
        loaded: LoadedDraft,
        result: ComparisonResult,
        addedStartTimes: ReadonlySet<number>,
    ): ComparisonView {
        const Ll = this.localization.getLL();
        const subtitle = this.draftPresenter.getSubtitle(loaded);
        if (!result.hasDifferences()) {
            return new ComparisonStatusView(
                ComparisonKind.Identical,
                subtitle,
                Ll.noteComparison.identicalTitle(),
                Ll.noteComparison.identicalBody(),
                null,
                this.sampleContent.isShown(),
            );
        }

        return new ComparisonResultView(
            subtitle,
            result.saidOnly.map(
                (passage) =>
                    new SaidPassageView(
                        passage.topic,
                        TimecodeFormatter.getTimecode(passage.startMs),
                        this.getQuote(passage.text),
                        passage.startMs,
                        addedStartTimes.has(passage.startMs),
                    ),
            ),
            result.notedOnly,
            result.matched.map(
                (matched) =>
                    new MatchedNoteView(
                        matched.note,
                        `${TimecodeFormatter.getTimecode(matched.startMs)} · ${this.getQuote(matched.text)}`,
                    ),
            ),
            this.sampleContent.isShown(),
        );
    }

    public getRunningView(loaded: LoadedDraft): ComparisonStatusView {
        const Ll = this.localization.getLL();

        return new ComparisonStatusView(
            ComparisonKind.Running,
            this.draftPresenter.getSubtitle(loaded),
            Ll.noteComparison.runningTitle(),
            Ll.noteComparison.runningBody(),
            null,
            this.sampleContent.isShown(),
        );
    }

    public getWaitingView(loaded: LoadedDraft): ComparisonStatusView {
        const Ll = this.localization.getLL();

        return new ComparisonStatusView(
            ComparisonKind.Waiting,
            this.draftPresenter.getSubtitle(loaded),
            Ll.noteComparison.waitingTitle(),
            Ll.noteComparison.waitingBody(),
            null,
            this.sampleContent.isShown(),
        );
    }

    private getQuote(text: string): string {
        return this.localization.getLL().subjectSearch.quote({ text });
    }
}

Container.register(
    ComparisonPresenter,
    () =>
        new ComparisonPresenter(
            Container.get(Localization),
            Container.get(DraftPresenter),
            Container.get(SampleContent),
        ),
);
