import type { Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { TranscriptChunkAssembler } from '@/Pipeline';
import {
    PatientSearchRequest,
    type TranscriptSearchHit,
    type TranscriptSearchResult,
} from '@/Retrieval';
import { TimecodeFormatter } from '../Wording/TimecodeFormatter';
import { DateFormatter } from './DateFormatter';
import { PassageQuoteFormatter } from './PassageQuoteFormatter';
import { PassageQuote } from './Value/PassageQuote';
import { PassageSegment } from './Value/PassageSegment';
import { PassagesView } from './Value/PassagesView';
import { PassageTarget } from './Value/PassageTarget';
import { PassageView } from './Value/PassageView';
import { PassageVoice } from './Value/PassageVoice';

/**
 * PassageFormatter - the passages (G5) of docs/DESIGN.md § 2.8: the
 * code-counted title, the dated cards, the exact/near-meaning badges and the
 * period the hits span. Each card quotes its voices, the matched words bold,
 * and the whole passage on demand.
 */
export class PassageFormatter {
    private static readonly QUOTE_MARKER = '\u0000';

    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: DateFormatter,
        private readonly quoteFormatter: PassageQuoteFormatter,
    ) {}

    public getPassageView(
        hit: TranscriptSearchHit,
        encounter: Encounter | null,
        isYearShown = false,
        query = '',
    ): PassageView {
        const Ll = this.localization.getLL();
        const dateLabel =
            encounter === null ? '' : this.dateFormatter.getDateLabel(encounter.getCreatedAt(), isYearShown);
        const speakerLabel = PassageFormatter.getSpeakerLabel(
            hit.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL,
            Ll,
        );
        const voices = PassageFormatter.getVoices(hit.text, speakerLabel, Ll);
        const languageTag = encounter === null ? this.localization.getLocale() : encounter.getLanguageTag();
        const badgeLabel = hit.score.isExactMatch ? Ll.subjectSearch.exactMatch() : Ll.subjectSearch.nearMeaning();

        return new PassageView(
            new PassageTarget(hit.provenance.chunkId, hit.provenance.encounterId, hit.provenance.startMs),
            dateLabel,
            voices.length > 1 ? null : speakerLabel,
            this.getQuote(voices, query, languageTag, Ll),
            badgeLabel,
            hit.score.isExactMatch,
            Ll.subjectSearch.openAt({ time: TimecodeFormatter.getTimecode(hit.provenance.startMs) }),
        );
    }

    public getPassagesView(
        result: TranscriptSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
        query = '',
    ): PassagesView {
        const Ll = this.localization.getLL();
        const nbPassages = result.hits.length;
        const isYearShown = this.dateFormatter.isYearShown(PassageFormatter.getHitDates(result.hits, encountersById));
        const passages = result.hits.map((hit) =>
            this.getPassageView(hit, encountersById.get(hit.provenance.encounterId) ?? null, isYearShown, query),
        );

        return new PassagesView(
            PassageFormatter.getTitle(result.hits, Ll),
            this.getPeriodLabel(result.hits, encountersById, isYearShown, Ll),
            passages,
            PassageFormatter.getRemainingLabel(nbPassages, Ll),
        );
    }

    private static getRemainingLabel(nbPassages: number, Ll: TranslationFunctions): string | null {
        const remainingCount = Math.max(0, nbPassages - PassagesView.VISIBLE_PASSAGE_COUNT);
        if (remainingCount === 1) {
            return Ll.subjectSearch.seeOtherPassageOne();
        }
        if (remainingCount > 1) {
            return Ll.subjectSearch.seeOtherPassages({ count: remainingCount });
        }

        return null;
    }

    /** The words of each voice in turn: the P:/T: prefixes are dropped and the
     * consecutive lines of one voice merge. */
    private static getVoices(text: string, defaultSpeakerLabel: string, Ll: TranslationFunctions): PassageVoice[] {
        const voices: PassageVoice[] = [];
        for (const line of text.split('\n')) {
            const prefix = PassageFormatter.getVoicePrefix(line);
            const content = line.slice(prefix.length).trim();
            if (content === '') {
                continue;
            }
            const speakerLabel =
                prefix === ''
                    ? defaultSpeakerLabel
                    : PassageFormatter.getSpeakerLabel(
                          prefix === TranscriptChunkAssembler.THERAPIST_PREFIX,
                          Ll,
                      );
            const previous = voices[voices.length - 1];
            if (previous !== undefined && previous.speakerLabel === speakerLabel) {
                voices[voices.length - 1] = new PassageVoice(speakerLabel, `${previous.text} ${content}`);
            } else {
                voices.push(new PassageVoice(speakerLabel, content));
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
        hits: readonly TranscriptSearchHit[],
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
            ? Ll.subjectSearch.nbEncountersOne()
            : Ll.subjectSearch.nbEncountersMany({ count: nbEncounters });
    }

    private static getNbPassagesLabel(nbPassages: number, Ll: TranslationFunctions): string {
        return nbPassages === 1
            ? Ll.subjectSearch.nbPassagesOne()
            : Ll.subjectSearch.nbPassagesMany({ count: nbPassages });
    }

    private static getSpeakerLabel(isTherapist: boolean, Ll: TranslationFunctions): string {
        return isTherapist ? Ll.encounter.you() : Ll.encounter.patient();
    }

    /** At the search cap the total is unknown: the title names the closest passages, never a total. */
    private static getTitle(hits: readonly TranscriptSearchHit[], Ll: TranslationFunctions): string {
        if (hits.length >= PatientSearchRequest.DEFAULT_TOP_K) {
            return Ll.subjectSearch.closestPassages({ count: hits.length });
        }
        const nbEncounters = new Set(hits.map((hit) => hit.provenance.encounterId)).size;

        return Ll.subjectSearch.passageSummary({
            passages: PassageFormatter.getNbPassagesLabel(hits.length, Ll),
            encounters: PassageFormatter.getNbEncountersLabel(nbEncounters, Ll),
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
                ? Ll.subjectSearch.quote({ text: PassageFormatter.QUOTE_MARKER })
                : Ll.subjectSearch.voicedQuote({ speaker: speakerLabel, text: PassageFormatter.QUOTE_MARKER });
        const [prefix = '', suffix = ''] = rendered.split(PassageFormatter.QUOTE_MARKER);

        return { prefix, suffix };
    }

    private static decorate(
        voice: PassageVoice,
        segments: readonly PassageSegment[],
        hasVoices: boolean,
        Ll: TranslationFunctions,
    ): PassageSegment[] {
        const affixes = PassageFormatter.getAffixes(hasVoices ? voice.speakerLabel : null, Ll);

        return [new PassageSegment(affixes.prefix, false), ...segments, new PassageSegment(affixes.suffix, false)];
    }

    /** The visible window of the passage the query hits, else of its first
     * voice, and every voice once the card is opened. */
    private getQuote(
        voices: readonly PassageVoice[],
        query: string,
        languageTag: string,
        Ll: TranslationFunctions,
    ): PassageQuote {
        const visibleVoices = voices.length === 0 ? [new PassageVoice('', '')] : voices;
        const quotes = visibleVoices.map((voice) => this.quoteFormatter.getQuote(voice.text, query, languageTag));
        const matchedIndex = quotes.findIndex((quote) => quote.full.some((segment) => segment.isMatch));
        const visibleIndex = Math.max(matchedIndex, 0);
        const hasVoices = voices.length > 1;
        const visibleVoice = visibleVoices[visibleIndex] as PassageVoice;
        const visibleQuote = quotes[visibleIndex] as PassageQuote;
        const collapsed = PassageFormatter.decorate(visibleVoice, visibleQuote.collapsed, hasVoices, Ll);
        const full: PassageSegment[] = [];
        visibleVoices.forEach((voice, index) => {
            if (index > 0) {
                full.push(new PassageSegment('\n', false));
            }
            full.push(...PassageFormatter.decorate(voice, (quotes[index] as PassageQuote).full, hasVoices, Ll));
        });
        const collapsedText = collapsed.map((segment) => segment.text).join('');
        const fullText = full.map((segment) => segment.text).join('');

        return new PassageQuote(collapsed, full, collapsedText !== fullText);
    }

    private getPeriodLabel(
        hits: readonly TranscriptSearchHit[],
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
            return Ll.subjectSearch.periodSingle({ date: range.firstLabel });
        }

        return Ll.subjectSearch.periodRange({ first: range.firstLabel, last: range.lastLabel });
    }
}

Container.register(
    PassageFormatter,
    () =>
        new PassageFormatter(
            Container.get(Localization),
            Container.get(DateFormatter),
            Container.get(PassageQuoteFormatter),
        ),
);
