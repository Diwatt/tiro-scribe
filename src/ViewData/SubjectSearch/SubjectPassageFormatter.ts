import dayjs from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { TranscriptSearchHit, TranscriptSearchResult } from '@/Retrieval';
import { SubjectDateFormatter } from './SubjectDateFormatter';
import { SubjectPassageReading } from './Value/SubjectPassageReading';
import { SubjectPassagesView } from './Value/SubjectPassagesView';

dayjs.extend(duration);

/**
 * SubjectPassageFormatter - the passage answer (G5) of docs/DESIGN.md § 2.8:
 * the code-counted summary, the dated passage cards, the exact/near-meaning
 * badges and the period the hits span.
 */
export class SubjectPassageFormatter {
    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: SubjectDateFormatter,
    ) {}

    public getPassageReading(hit: TranscriptSearchHit, encounter: Encounter | null): SubjectPassageReading {
        const Ll = this.translationFunctions();
        const dateLabel = encounter === null ? '' : this.dateFormatter.getDateLabel(encounter.getCreatedAt());
        const speakerLabel =
            hit.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL ? Ll.encounter.you() : Ll.encounter.patient();
        const badgeLabel = hit.isExactMatch ? Ll.subjectSearch.exactMatch() : Ll.subjectSearch.nearMeaning();

        return new SubjectPassageReading(
            hit.chunkId,
            hit.encounterId,
            hit.startMs,
            dateLabel,
            speakerLabel,
            hit.text,
            SubjectPassageFormatter.getTimeLabel(hit.startMs),
            badgeLabel,
            hit.isExactMatch,
            Ll.subjectSearch.openInEncounter(),
        );
    }

    public getPassagesView(
        question: string,
        result: TranscriptSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
    ): SubjectPassagesView {
        const Ll = this.translationFunctions();
        const nbPassages = result.hits.length;
        const nbEncounters = new Set(result.hits.map((hit) => hit.encounterId)).size;
        const remainingCount = Math.max(0, nbPassages - SubjectPassagesView.VISIBLE_PASSAGE_COUNT);
        let remainingLabel: string | null = null;
        if (remainingCount === 1) {
            remainingLabel = Ll.subjectSearch.seeOtherPassageOne();
        } else if (remainingCount > 1) {
            remainingLabel = Ll.subjectSearch.seeOtherPassages({ count: remainingCount });
        }
        const summary = Ll.subjectSearch.passageSummary({
            passages: SubjectPassageFormatter.getNbPassagesLabel(nbPassages, Ll),
            encounters: SubjectPassageFormatter.getNbEncountersLabel(nbEncounters, Ll),
        });
        const passages = result.hits.map((hit) =>
            this.getPassageReading(hit, encountersById.get(hit.encounterId) ?? null),
        );

        return new SubjectPassagesView(
            question,
            summary,
            this.getPeriodLabel(result.hits, encountersById, Ll),
            Ll.subjectSearch.passageIntro(),
            passages,
            remainingLabel,
            Ll.subjectSearch.evolutionAction(),
            Ll.subjectSearch.passagePrivacyNote(),
        );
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

    private getPeriodLabel(
        hits: readonly TranscriptSearchHit[],
        encountersById: ReadonlyMap<string, Encounter>,
        Ll: TranslationFunctions,
    ): string | null {
        const range = this.dateFormatter.getDateRange(
            hits.map((hit) => hit.encounterId),
            encountersById,
        );
        if (range === null) {
            return null;
        }
        if (range.isSingleDay()) {
            return Ll.subjectSearch.periodSingle({ date: range.firstLabel });
        }

        return Ll.subjectSearch.periodRange({ first: range.firstLabel, last: range.lastLabel });
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    SubjectPassageFormatter,
    () => new SubjectPassageFormatter(Container.get(Localization), Container.get(SubjectDateFormatter)),
);
