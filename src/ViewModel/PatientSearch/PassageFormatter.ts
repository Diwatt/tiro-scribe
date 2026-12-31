import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { TranscriptSearchHit, TranscriptSearchResult } from '@/Retrieval';
import { DateFormatter } from './DateFormatter';
import { PassageView } from './Value/PassageView';
import { PassagesView } from './Value/PassagesView';

dayjs.extend(duration);

/**
 * PassageFormatter - the passage answer (G5) of docs/DESIGN.md § 2.8:
 * the code-counted summary, the dated passage cards, the exact/near-meaning
 * badges and the period the hits span.
 */
export class PassageFormatter {
    private static readonly SPEAKER_PREFIX = /^[PT]:\s*/;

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
        const speakerLabel =
            hit.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL ? Ll.encounter.you() : Ll.encounter.patient();
        const badgeLabel = hit.isExactMatch ? Ll.subjectSearch.exactMatch() : Ll.subjectSearch.nearMeaning();

        return new PassageView(
            hit.chunkId,
            hit.encounterId,
            hit.startMs,
            dateLabel,
            speakerLabel,
            this.getQuote(hit.text),
            PassageFormatter.getTimeLabel(hit.startMs),
            badgeLabel,
            hit.isExactMatch,
            Ll.subjectSearch.openInEncounter(),
        );
    }

    public getPassagesView(
        question: string,
        result: TranscriptSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
    ): PassagesView {
        const Ll = this.localization.getLL();
        const nbPassages = result.hits.length;
        const nbEncounters = new Set(result.hits.map((hit) => hit.encounterId)).size;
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
        const summary = Ll.subjectSearch.passageSummary({
            passages: PassageFormatter.getNbPassagesLabel(nbPassages, Ll),
            encounters: PassageFormatter.getNbEncountersLabel(nbEncounters, Ll),
        });
        const passages = result.hits.map((hit) =>
            this.getPassageView(hit, encountersById.get(hit.encounterId) ?? null, isYearShown),
        );

        return new PassagesView(
            question,
            summary,
            this.getPeriodLabel(result.hits, encountersById, isYearShown, Ll),
            Ll.subjectSearch.passageIntro(),
            passages,
            remainingLabel,
            Ll.subjectSearch.evolutionAction(),
            Ll.subjectSearch.passagePrivacyNote(),
        );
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

    private static getTimeLabel(startMs: number): string {
        const total: Duration = dayjs.duration(Math.max(0, startMs));
        const minutes = Math.floor(total.asMinutes());

        return `${String(minutes).padStart(2, '0')}:${total.format('ss')}`;
    }

    /** The stored chunk text as a readable quote: the P:/T: speaker prefixes are
     * dropped (the card already names the speaker) and the consecutive turns of
     * one speaker merge into a single paragraph. */
    private getQuote(text: string): string {
        const paragraphs: string[] = [];
        let previousSpeaker = '';
        for (const line of text.split('\n')) {
            const match = PassageFormatter.SPEAKER_PREFIX.exec(line);
            const speaker = match === null ? '' : match[0];
            const content = line.slice(match?.[0].length ?? 0).trim();
            if (content === '') {
                continue;
            }
            if (paragraphs.length > 0 && speaker === previousSpeaker) {
                paragraphs[paragraphs.length - 1] = `${paragraphs[paragraphs.length - 1]} ${content}`;
            } else {
                paragraphs.push(content);
            }
            previousSpeaker = speaker;
        }

        return paragraphs.join('\n\n');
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
