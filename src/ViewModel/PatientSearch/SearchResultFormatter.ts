import type { Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { TranscriptChunkAssembler } from '@/Pipeline';
import {
    type SearchResult,
    type SearchResultCollection,
    PatientSearchRequest,
} from '@/Retrieval';
import { TimecodeFormatter } from '../Wording/TimecodeFormatter';
import { DateFormatter } from './DateFormatter';
import { SearchResultQuoteFormatter } from './SearchResultQuoteFormatter';
import { SearchResultQuote } from './Value/SearchResultQuote';
import { SearchResultSegment } from './Value/SearchResultSegment';
import { SearchResultListView } from './Value/SearchResultListView';
import { SearchResultTarget } from './Value/SearchResultTarget';
import { SearchResultView } from './Value/SearchResultView';
import { SearchResultVoice } from './Value/SearchResultVoice';

/**
 * SearchResultFormatter - the passages (G5) of docs/DESIGN.md § 2.8: the
 * code-counted title, the dated cards, the exact/near-meaning badges and the
 * period the hits span. Each card quotes its voices, the matched words bold,
 * and the whole passage on demand.
 */
export class SearchResultFormatter {
    private static readonly QUOTE_MARKER = '\u0000';

    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: DateFormatter,
        private readonly quoteFormatter: SearchResultQuoteFormatter,
    ) {}

    public getSearchResultView(
        hit: SearchResult,
        encounter: Encounter | null,
        isYearShown = false,
        query = '',
    ): SearchResultView {
        const Ll = this.localization.getLL();
        const dateLabel =
            encounter === null ? '' : this.dateFormatter.getDateLabel(encounter.getCreatedAt(), isYearShown);
        const speakerLabel = SearchResultFormatter.getSpeakerLabel(
            hit.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL,
            Ll,
        );
        const voices = SearchResultFormatter.getVoices(hit.text, speakerLabel, Ll);
        const languageTag = encounter === null ? this.localization.getLocale() : encounter.getLanguageTag();
        const badgeLabel = hit.score.isExactMatch ? Ll.patientSearch.exactMatch() : Ll.patientSearch.nearMeaning();

        return new SearchResultView(
            new SearchResultTarget(hit.provenance.chunkId, hit.provenance.encounterId, hit.provenance.startMs),
            dateLabel,
            voices.length > 1 ? null : speakerLabel,
            this.getQuote(voices, query, languageTag, Ll),
            badgeLabel,
            hit.score.isExactMatch,
            Ll.patientSearch.openAt({ time: TimecodeFormatter.getTimecode(hit.provenance.startMs) }),
        );
    }

    public getSearchResultListView(
        result: SearchResultCollection,
        encountersById: ReadonlyMap<string, Encounter>,
        query = '',
    ): SearchResultListView {
        const Ll = this.localization.getLL();
        const nbPassages = result.results.length;
        const isYearShown = this.dateFormatter.isYearShown(SearchResultFormatter.getHitDates(result.results, encountersById));
        const passages = result.results.map((hit) =>
            this.getSearchResultView(hit, encountersById.get(hit.provenance.encounterId) ?? null, isYearShown, query),
        );

        return new SearchResultListView(
            SearchResultFormatter.getTitle(result.results, Ll),
            this.getPeriodLabel(result.results, encountersById, isYearShown, Ll),
            passages,
            SearchResultFormatter.getRemainingLabel(nbPassages, Ll),
        );
    }

    private static getRemainingLabel(nbPassages: number, Ll: TranslationFunctions): string | null {
        const remainingCount = Math.max(0, nbPassages - SearchResultListView.VISIBLE_PASSAGE_COUNT);
        if (remainingCount === 1) {
            return Ll.patientSearch.seeOtherPassageOne();
        }
        if (remainingCount > 1) {
            return Ll.patientSearch.seeOtherPassages({ count: remainingCount });
        }

        return null;
    }

    /** The words of each voice in turn: the P:/T: prefixes are dropped and the
     * consecutive lines of one voice merge. */
    private static getVoices(text: string, defaultSpeakerLabel: string, Ll: TranslationFunctions): SearchResultVoice[] {
        const voices: SearchResultVoice[] = [];
        for (const line of text.split('\n')) {
            const prefix = SearchResultFormatter.getVoicePrefix(line);
            const content = line.slice(prefix.length).trim();
            if (content === '') {
                continue;
            }
            const speakerLabel =
                prefix === ''
                    ? defaultSpeakerLabel
                    : SearchResultFormatter.getSpeakerLabel(
                          prefix === TranscriptChunkAssembler.THERAPIST_PREFIX,
                          Ll,
                      );
            const previous = voices[voices.length - 1];
            if (previous !== undefined && previous.speakerLabel === speakerLabel) {
                voices[voices.length - 1] = new SearchResultVoice(speakerLabel, `${previous.text} ${content}`);
            } else {
                voices.push(new SearchResultVoice(speakerLabel, content));
            }
        }

        return voices;
    }

    /** The chunk text marks its voices with the assembler's own prefixes. */
    private static getVoicePrefix(line: string): string {
        if (line.startsWith(TranscriptChunkAssembler.THERAPIST_PREFIX)) {
            return TranscriptChunkAssembler.THERAPIST_PREFIX;
        }
        if (line.startsWith(TranscriptChunkAssembler.PATIENT_PREFIX)) {
            return TranscriptChunkAssembler.PATIENT_PREFIX;
        }

        return '';
    }

    private static getHitDates(
        hits: readonly SearchResult[],
        encountersById: ReadonlyMap<string, Encounter>,
    ): Dayjs[] {
        const dates: Dayjs[] = [];
        for (const hit of hits) {
            const encounter = encountersById.get(hit.provenance.encounterId);
            if (encounter !== undefined) {
                dates.push(encounter.getCreatedAt());
            }
        }

        return dates;
    }

    private static getNbEncountersLabel(nbEncounters: number, Ll: TranslationFunctions): string {
        return nbEncounters === 1
            ? Ll.patientSearch.nbEncountersOne()
            : Ll.patientSearch.nbEncountersMany({ count: nbEncounters });
    }

    private static getNbPassagesLabel(nbPassages: number, Ll: TranslationFunctions): string {
        return nbPassages === 1
            ? Ll.patientSearch.nbPassagesOne()
            : Ll.patientSearch.nbPassagesMany({ count: nbPassages });
    }

    private static getSpeakerLabel(isTherapist: boolean, Ll: TranslationFunctions): string {
        return isTherapist ? Ll.encounter.you() : Ll.encounter.patient();
    }

    /** At the search cap the total is unknown: the title names the closest passages, never a total. */
    private static getTitle(hits: readonly SearchResult[], Ll: TranslationFunctions): string {
        if (hits.length >= PatientSearchRequest.DEFAULT_TOP_K) {
            return Ll.patientSearch.closestPassages({ count: hits.length });
        }
        const nbEncounters = new Set(hits.map((hit) => hit.provenance.encounterId)).size;

        return Ll.patientSearch.passageSummary({
            passages: SearchResultFormatter.getNbPassagesLabel(hits.length, Ll),
            encounters: SearchResultFormatter.getNbEncountersLabel(nbEncounters, Ll),
        });
    }

    /** The quote marks and the voice name around the inner segments, taken from
     * the localized templates so no wording lives here. */
    private static getAffixes(
        speakerLabel: string | null,
        Ll: TranslationFunctions,
    ): { prefix: string; suffix: string } {
        const rendered =
            speakerLabel === null
                ? Ll.patientSearch.quote({ text: SearchResultFormatter.QUOTE_MARKER })
                : Ll.patientSearch.voicedQuote({ speaker: speakerLabel, text: SearchResultFormatter.QUOTE_MARKER });
        const [prefix = '', suffix = ''] = rendered.split(SearchResultFormatter.QUOTE_MARKER);

        return { prefix, suffix };
    }

    private static decorate(
        voice: SearchResultVoice,
        segments: readonly SearchResultSegment[],
        hasVoices: boolean,
        Ll: TranslationFunctions,
    ): SearchResultSegment[] {
        const affixes = SearchResultFormatter.getAffixes(hasVoices ? voice.speakerLabel : null, Ll);

        return [new SearchResultSegment(affixes.prefix, false), ...segments, new SearchResultSegment(affixes.suffix, false)];
    }

    /** The visible window of the passage the query hits, else of its first
     * voice, and every voice once the card is opened. */
    private getQuote(
        voices: readonly SearchResultVoice[],
        query: string,
        languageTag: string,
        Ll: TranslationFunctions,
    ): SearchResultQuote {
        const visibleVoices = voices.length === 0 ? [new SearchResultVoice('', '')] : voices;
        const quotes = visibleVoices.map((voice) => this.quoteFormatter.getQuote(voice.text, query, languageTag));
        const matchedIndex = quotes.findIndex((quote) => quote.full.some((segment) => segment.isMatch));
        const visibleIndex = Math.max(matchedIndex, 0);
        const hasVoices = voices.length > 1;
        const visibleVoice = visibleVoices[visibleIndex] as SearchResultVoice;
        const visibleQuote = quotes[visibleIndex] as SearchResultQuote;
        const collapsed = SearchResultFormatter.decorate(visibleVoice, visibleQuote.collapsed, hasVoices, Ll);
        const full: SearchResultSegment[] = [];
        visibleVoices.forEach((voice, index) => {
            if (index > 0) {
                full.push(new SearchResultSegment('\n', false));
            }
            full.push(...SearchResultFormatter.decorate(voice, (quotes[index] as SearchResultQuote).full, hasVoices, Ll));
        });
        const collapsedText = collapsed.map((segment) => segment.text).join('');
        const fullText = full.map((segment) => segment.text).join('');

        return new SearchResultQuote(collapsed, full, collapsedText !== fullText);
    }

    private getPeriodLabel(
        hits: readonly SearchResult[],
        encountersById: ReadonlyMap<string, Encounter>,
        isYearShown: boolean,
        Ll: TranslationFunctions,
    ): string | null {
        const range = this.dateFormatter.getDateRange(
            hits.map((hit) => hit.provenance.encounterId),
            encountersById,
            isYearShown,
        );
        if (range === null) {
            return null;
        }
        if (range.isSingleDay()) {
            return Ll.patientSearch.periodSingle({ date: range.firstLabel });
        }

        return Ll.patientSearch.periodRange({ first: range.firstLabel, last: range.lastLabel });
    }
}

Container.register(
    SearchResultFormatter,
    () =>
        new SearchResultFormatter(
            Container.get(Localization),
            Container.get(DateFormatter),
            Container.get(SearchResultQuoteFormatter),
        ),
);
