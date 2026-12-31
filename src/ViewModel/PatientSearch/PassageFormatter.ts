import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { type TranscriptSearchHit, TranscriptSearchRequest, type TranscriptSearchResult } from '@/Retrieval';
import { DateFormatter } from './DateFormatter';
import { PassageExcerpt } from './Value/PassageExcerpt';
import { PassageView } from './Value/PassageView';
import { PassagesView } from './Value/PassagesView';

dayjs.extend(duration);

/**
 * PassageFormatter - the passages (G5) of docs/DESIGN.md § 2.8: the
 * code-counted title, the dated cards, the exact/near-meaning badges and the
 * period the hits span.
 */
export class PassageFormatter {
    private static readonly SPEAKER_PREFIX = /^[PT]:\s*/;
    private static readonly THERAPIST_PREFIX = 'T:';

    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: DateFormatter,
    ) {}

    public getPassageView(
        hit: TranscriptSearchHit,
        encounter: Encounter | null,
        isYearShown = false,
    ): PassageView {
        const Ll = this.localization.getLL();
        const dateLabel =
            encounter === null ? '' : this.dateFormatter.getDateLabel(encounter.getCreatedAt(), isYearShown);
        const speakerLabel = PassageFormatter.getSpeakerLabel(
            hit.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL,
            Ll,
        );
        const excerpts = PassageFormatter.getExcerpts(hit.text, speakerLabel, Ll);
        const badgeLabel = hit.isExactMatch ? Ll.subjectSearch.exactMatch() : Ll.subjectSearch.nearMeaning();

        return new PassageView(
            hit.chunkId,
            hit.encounterId,
            hit.startMs,
            dateLabel,
            excerpts.length > 1 ? null : speakerLabel,
            PassageFormatter.getQuote(excerpts, Ll),
            badgeLabel,
            hit.isExactMatch,
            Ll.subjectSearch.openAt({ time: PassageFormatter.getTimeLabel(hit.startMs) }),
        );
    }

    public getPassagesView(
        result: TranscriptSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
    ): PassagesView {
        const Ll = this.localization.getLL();
        const nbPassages = result.hits.length;
        const isYearShown = this.dateFormatter.isYearShown(
            PassageFormatter.getHitDates(result.hits, encountersById),
        );
        const remainingCount = Math.max(0, nbPassages - PassagesView.VISIBLE_PASSAGE_COUNT);
        let remainingLabel: string | null = null;
        if (remainingCount === 1) {
            remainingLabel = Ll.subjectSearch.seeOtherPassageOne();
        } else if (remainingCount > 1) {
            remainingLabel = Ll.subjectSearch.seeOtherPassages({ count: remainingCount });
        }
        const passages = result.hits.map((hit) =>
            this.getPassageView(hit, encountersById.get(hit.encounterId) ?? null, isYearShown),
        );

        return new PassagesView(
            PassageFormatter.getTitle(result.hits, Ll),
            this.getPeriodLabel(result.hits, encountersById, isYearShown, Ll),
            passages,
            remainingLabel,
        );
    }

    /** The words of each voice in turn: the P:/T: prefixes are dropped and the
     * consecutive lines of one voice merge. */
    private static getExcerpts(text: string, defaultSpeakerLabel: string, Ll: TranslationFunctions): PassageExcerpt[] {
        const excerpts: PassageExcerpt[] = [];
        for (const line of text.split('\n')) {
            const prefix = PassageFormatter.SPEAKER_PREFIX.exec(line)?.[0] ?? '';
            const content = line.slice(prefix.length).trim();
            if (content === '') {
                continue;
            }
            const speakerLabel =
                prefix === ''
                    ? defaultSpeakerLabel
                    : PassageFormatter.getSpeakerLabel(prefix.startsWith(PassageFormatter.THERAPIST_PREFIX), Ll);
            const previous = excerpts[excerpts.length - 1];
            if (previous !== undefined && previous.speakerLabel === speakerLabel) {
                excerpts[excerpts.length - 1] = new PassageExcerpt(speakerLabel, `${previous.text} ${content}`);
            } else {
                excerpts.push(new PassageExcerpt(speakerLabel, content));
            }
        }

        return excerpts;
    }

    private static getHitDates(
        hits: readonly TranscriptSearchHit[],
        encountersById: ReadonlyMap<string, Encounter>,
    ): Dayjs[] {
        const dates: Dayjs[] = [];
        for (const hit of hits) {
            const encounter = encountersById.get(hit.encounterId);
            if (encounter !== undefined) {
                dates.push(encounter.getCreatedAt());
            }
        }

        return dates;
    }

    private static getNbEncountersLabel(nbEncounters: number, Ll: TranslationFunctions): string {
        return nbEncounters === 1
            ? Ll.subjectSearch.nbEncountersOne()
            : Ll.subjectSearch.nbEncountersMany({ count: nbEncounters });
    }

    private static getNbPassagesLabel(nbPassages: number, Ll: TranslationFunctions): string {
        return nbPassages === 1
            ? Ll.subjectSearch.nbPassagesOne()
            : Ll.subjectSearch.nbPassagesMany({ count: nbPassages });
    }

    private static getQuote(excerpts: readonly PassageExcerpt[], Ll: TranslationFunctions): string {
        if (excerpts.length > 1) {
            return excerpts
                .map((excerpt) => Ll.subjectSearch.voicedQuote({ speaker: excerpt.speakerLabel, text: excerpt.text }))
                .join('\n');
        }

        return Ll.subjectSearch.quote({ text: excerpts[0]?.text ?? '' });
    }

    private static getSpeakerLabel(isTherapist: boolean, Ll: TranslationFunctions): string {
        return isTherapist ? Ll.encounter.you() : Ll.encounter.patient();
    }

    private static getTimeLabel(startMs: number): string {
        const total: Duration = dayjs.duration(Math.max(0, startMs));
        const minutes = Math.floor(total.asMinutes());

        return `${String(minutes).padStart(2, '0')}:${total.format('ss')}`;
    }

    /** At the search cap the total is unknown: the title names the closest passages, never a total. */
    private static getTitle(hits: readonly TranscriptSearchHit[], Ll: TranslationFunctions): string {
        if (hits.length >= TranscriptSearchRequest.DEFAULT_TOP_K) {
            return Ll.subjectSearch.closestPassages({ count: hits.length });
        }
        const nbEncounters = new Set(hits.map((hit) => hit.encounterId)).size;

        return Ll.subjectSearch.passageSummary({
            passages: PassageFormatter.getNbPassagesLabel(hits.length, Ll),
            encounters: PassageFormatter.getNbEncountersLabel(nbEncounters, Ll),
        });
    }

    private getPeriodLabel(
        hits: readonly TranscriptSearchHit[],
        encountersById: ReadonlyMap<string, Encounter>,
        isYearShown: boolean,
        Ll: TranslationFunctions,
    ): string | null {
        const range = this.dateFormatter.getDateRange(
            hits.map((hit) => hit.encounterId),
            encountersById,
            isYearShown,
        );
        if (range === null) {
            return null;
        }
        if (range.isSingleDay()) {
            return Ll.subjectSearch.periodSingle({ date: range.firstLabel });
        }

        return Ll.subjectSearch.periodRange({ first: range.firstLabel, last: range.lastLabel });
    }
}

Container.register(
    PassageFormatter,
    () => new PassageFormatter(Container.get(Localization), Container.get(DateFormatter)),
);
