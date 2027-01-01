import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, SpeechTurn } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterSearchResultCollection,
    PatientEvolution,
    SearchResult,
    SearchResultCollection,
    SearchResultProvenance,
    SearchResultScore,
    PatientIndexPreparation,
    PatientSearchRequest,
} from '@/Retrieval';
import { EvolutionEntryKind } from '@/ViewModel/PatientSearch/Value/EvolutionEntryKind';
import type { SearchResultQuote } from '@/ViewModel/PatientSearch/Value/SearchResultQuote';
import type { SearchResultSegment } from '@/ViewModel/PatientSearch/Value/SearchResultSegment';
import { NoticeKind } from '@/ViewModel/PatientSearch/Value/NoticeKind';
import { PatientSearchViewKind } from '@/ViewModel/PatientSearch/Value/PatientSearchViewKind';
import type { ThemeFormatter } from '@/ViewModel/PatientSearch/ThemeFormatter';
import { StartFormatter } from '@/ViewModel/PatientSearch/StartFormatter';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import { EvolutionFormatter } from '@/ViewModel/PatientSearch/EvolutionFormatter';
import { NoticeFormatter } from '@/ViewModel/PatientSearch/NoticeFormatter';
import { SearchResultFormatter } from '@/ViewModel/PatientSearch/SearchResultFormatter';
import { SearchResultQuoteFormatter } from '@/ViewModel/PatientSearch/SearchResultQuoteFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const dateFormatter = new DateFormatter(localization);
const startDisplay = new StartFormatter(localization, dateFormatter, { getSection: () => null } as unknown as ThemeFormatter);
const passageDisplay = new SearchResultFormatter(localization, dateFormatter, new SearchResultQuoteFormatter());
const evolutionDisplay = new EvolutionFormatter(localization, dateFormatter, passageDisplay);
const noticeDisplay = new NoticeFormatter(localization);

const encounterOf = (uuid: string, iso: string): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid,
        patientId: 'patient-1',
        createdAt: dayjs.utc(iso),
    });

const ENCOUNTER_YEAR = dayjs().year();

const encounterDate = (monthDay: string): string => `${ENCOUNTER_YEAR}-${monthDay}T10:00:00Z`;

const encounterMapOf = (encounters: readonly Encounter[]): ReadonlyMap<string, Encounter> =>
    new Map(encounters.map((encounter) => [encounter.getUuid(), encounter] as const));

const dateLabelOf = (iso: string): string =>
    dayjs.utc(iso).local().format(LL.patientList.dateFormat());

const dateLabelWithYearOf = (iso: string): string =>
    dayjs.utc(iso).local().format(LL.patientList.dateFormatWithYear());

const sentenceLabel = (label: string): string => (label.endsWith('.') ? label.slice(0, -1) : label);

const sentenceDateLabelOf = (iso: string): string => sentenceLabel(dateLabelOf(iso));

const hitOf = (
    options: {
        chunkId?: string;
        encounterId?: string;
        startMs?: number;
        text?: string;
        speakerLabel?: string;
        isExactMatch?: boolean;
    } = {},
): SearchResult =>
    new SearchResult(
        new SearchResultProvenance(
            options.chunkId ?? 'chunk-1',
            options.encounterId ?? 'enc-1',
            options.startMs ?? 134_000,
            (options.startMs ?? 134_000) + 5_000,
        ),
        'patient-1',
        options.text ?? 'We met on Sunday, it was tense.',
        options.speakerLabel ?? 'patient',
        new SearchResultScore(options.isExactMatch ?? true, 0.8, 0.03),
    );

const presenceOf = (
    encounterId: string,
    hits: readonly SearchResult[],
    isIndexed = true,
): EncounterSearchResultCollection => new EncounterSearchResultCollection(encounterId, isIndexed, hits);

const segmentsTextOf = (segments: readonly SearchResultSegment[]): string =>
    segments.map((segment) => segment.text).join('');

const quoteTextOf = (quote: SearchResultQuote): string => segmentsTextOf(quote.full);

const collapsedTextOf = (quote: SearchResultQuote): string => segmentsTextOf(quote.collapsed);

const boldTextsOf = (quote: SearchResultQuote): string[] =>
    quote.full.filter((segment) => segment.isMatch).map((segment) => segment.text);

const LONG_PASSAGE =
    `${'Nous avons parlé de beaucoup de choses sans importance pendant longtemps. '.repeat(4)}` +
    'Son nom, Marc Aurèle, est revenu plusieurs fois. ' +
    'Ensuite nous avons parlé de la pluie et du beau temps. '.repeat(4);

describe('PatientSearchFormatters', () => {
    describe('getStartView', () => {
        it('titles the screen and subtitles with the earliest encounter date', () => {
            const view = startDisplay.getStartView([
                encounterOf('enc-new', encounterDate('11-04')),
                encounterOf('enc-old', encounterDate('05-27')),
            ]);

            expect(view.kind).toBe(PatientSearchViewKind.Start);
            expect(view.title).toBe(LL.patientSearch.title());
            expect(view.subtitle).toBe(
                LL.patientSearch.subtitleMany({ count: 2, date: dateLabelOf(encounterDate('05-27')) }),
            );
            expect(view.suggestionsLabel).toBe(LL.patientSearch.suggestions());
            expect(view.suggestions).toEqual([
                LL.patientSearch.suggestionSleep(),
                LL.patientSearch.suggestionWork(),
                LL.patientSearch.suggestionFamily(),
            ]);
            expect(view.privacyNote).toBe(LL.patientSearch.privacyNote());
        });

        it('uses the singular subtitle for one encounter', () => {
            const view = startDisplay.getStartView([encounterOf('enc-1', encounterDate('05-27'))]);

            expect(view.subtitle).toBe(
                LL.patientSearch.subtitleOne({ date: dateLabelOf(encounterDate('05-27')) }),
            );
        });

        it('spells out the year when the encounters span several years', () => {
            const firstIso = `${ENCOUNTER_YEAR - 1}-05-27T10:00:00Z`;
            const view = startDisplay.getStartView([
                encounterOf('enc-new', encounterDate('11-04')),
                encounterOf('enc-old', firstIso),
            ]);

            expect(view.subtitle).toBe(
                LL.patientSearch.subtitleMany({ count: 2, date: dateLabelWithYearOf(firstIso) }),
            );
        });

        it('uses the empty subtitle without any encounter', () => {
            const view = startDisplay.getStartView([]);

            expect(view.subtitle).toBe(LL.patientSearch.subtitleEmpty());
        });
    });

    describe('getPreparationNotice', () => {
        it('hides the notice when the embedding model is unavailable', () => {
            expect(noticeDisplay.getPreparationNotice(new PatientIndexPreparation(false, 0, 12))).toBeNull();
        });

        it('hides the notice when every encounter is indexed', () => {
            expect(noticeDisplay.getPreparationNotice(new PatientIndexPreparation(true, 12, 12))).toBeNull();
        });

        it('states how many encounters the search covers', () => {
            const notice = noticeDisplay.getPreparationNotice(new PatientIndexPreparation(true, 9, 12));

            expect(notice?.label).toBe(LL.patientSearch.partialMany({ ready: 9, total: 12 }));
            expect(notice?.isInProgress).toBe(false);
        });

        it('uses the singular label for one ready encounter', () => {
            const notice = noticeDisplay.getPreparationNotice(new PatientIndexPreparation(true, 1, 12));

            expect(notice?.label).toBe(LL.patientSearch.partialOne({ total: 12 }));
        });
    });

    describe('getSearchResultView', () => {
        it('maps a patient hit with date, speaker, timestamp, exact badge and open label', () => {
            const encounter = encounterOf('enc-1', encounterDate('06-24'));

            const reading = passageDisplay.getSearchResultView(hitOf(), encounter);

            expect(reading.target.chunkId).toBe('chunk-1');
            expect(reading.target.encounterId).toBe('enc-1');
            expect(reading.target.startMs).toBe(134_000);
            expect(reading.dateLabel).toBe(dateLabelOf(encounterDate('06-24')));
            expect(reading.speakerLabel).toBe(LL.encounter.patient());
            expect(collapsedTextOf(reading.quote)).toBe(LL.patientSearch.quote({ text: 'We met on Sunday, it was tense.' }));
            expect(reading.quote.hasMore).toBe(false);
            expect(reading.badgeLabel).toBe(LL.patientSearch.exactMatch());
            expect(reading.isExactMatch).toBe(true);
            expect(reading.openLabel).toBe(LL.patientSearch.openAt({ time: '02:14' }));
        });

        it('marks a therapist phonetic hit as a close meaning without exact match', () => {
            const reading = passageDisplay.getSearchResultView(
                hitOf({
                    speakerLabel: SpeechTurn.THERAPIST_SPEAKER_LABEL,
                    isExactMatch: false,
                }),
                encounterOf('enc-1', encounterDate('06-24')),
            );

            expect(reading.speakerLabel).toBe(LL.encounter.you());
            expect(reading.badgeLabel).toBe(LL.patientSearch.nearMeaning());
            expect(reading.isExactMatch).toBe(false);
        });

        it('leaves the date label empty when the encounter is missing', () => {
            const reading = passageDisplay.getSearchResultView(hitOf(), null);

            expect(reading.dateLabel).toBe('');
        });

        it('names each voice of a passage held by two voices and merges the consecutive turns of one', () => {
            const reading = passageDisplay.getSearchResultView(
                hitOf({ text: 'T: How did the week go?\nP: Rather well.\nP: I slept better.\nT: Good.' }),
                encounterOf('enc-1', encounterDate('06-24')),
            );

            expect(reading.speakerLabel).toBeNull();
            expect(quoteTextOf(reading.quote)).toBe(
                [
                    LL.patientSearch.voicedQuote({ speaker: LL.encounter.you(), text: 'How did the week go?' }),
                    LL.patientSearch.voicedQuote({
                        speaker: LL.encounter.patient(),
                        text: 'Rather well. I slept better.',
                    }),
                    LL.patientSearch.voicedQuote({ speaker: LL.encounter.you(), text: 'Good.' }),
                ].join('\n'),
            );
            expect(collapsedTextOf(reading.quote)).toBe(
                LL.patientSearch.voicedQuote({ speaker: LL.encounter.you(), text: 'How did the week go?' }),
            );
            expect(reading.quote.hasMore).toBe(true);
        });

        it('bolds the matched words of a multi-voice passage after cleaning the P:/T: prefixes', () => {
            const text = 'T: Bonjour.\nP: Son nom, Marc Aurèle, est revenu.';
            const reading = passageDisplay.getSearchResultView(
                hitOf({ text }),
                encounterOf('enc-1', encounterDate('06-24')),
                false,
                'marc Aurel',
            );

            expect(reading.speakerLabel).toBeNull();
            expect(quoteTextOf(reading.quote)).toBe(
                [
                    LL.patientSearch.voicedQuote({ speaker: LL.encounter.you(), text: 'Bonjour.' }),
                    LL.patientSearch.voicedQuote({
                        speaker: LL.encounter.patient(),
                        text: 'Son nom, Marc Aurèle, est revenu.',
                    }),
                ].join('\n'),
            );
            expect(collapsedTextOf(reading.quote)).toBe(
                LL.patientSearch.voicedQuote({
                    speaker: LL.encounter.patient(),
                    text: 'Son nom, Marc Aurèle, est revenu.',
                }),
            );
            expect(boldTextsOf(reading.quote)).toEqual(['Marc', 'Aurèle']);
            expect(reading.quote.hasMore).toBe(true);
        });

        it('keeps a prefixed single turn without its prefix', () => {
            const reading = passageDisplay.getSearchResultView(
                hitOf({ text: 'P: I slept better.' }),
                encounterOf('enc-1', encounterDate('06-24')),
            );

            expect(reading.speakerLabel).toBe(LL.encounter.patient());
            expect(collapsedTextOf(reading.quote)).toBe(LL.patientSearch.quote({ text: 'I slept better.' }));
        });

        it('keeps an empty quote for a passage without words', () => {
            const reading = passageDisplay.getSearchResultView(
                hitOf({ text: 'P: \n' }),
                encounterOf('enc-1', encounterDate('06-24')),
            );

            expect(collapsedTextOf(reading.quote)).toBe(LL.patientSearch.quote({ text: '' }));
        });

        it('windows a long turn around the first matched words with ellipses on both sides', () => {
            const reading = passageDisplay.getSearchResultView(
                hitOf({ text: LONG_PASSAGE }),
                encounterOf('enc-1', encounterDate('06-24')),
                false,
                'marc aurel',
            );
            const collapsed = collapsedTextOf(reading.quote);
            const [prefix = '', suffix = ''] = LL.patientSearch.quote({ text: 'MARK' }).split('MARK');
            const inner = collapsed.slice(prefix.length + 1, collapsed.length - suffix.length - 1);

            expect(collapsed).toContain('Marc Aurèle');
            expect(collapsed.startsWith(`${prefix}…`)).toBe(true);
            expect(collapsed.endsWith(`…${suffix}`)).toBe(true);
            expect(LONG_PASSAGE).toContain(inner);
            expect(collapsed.length).toBeLessThan(LONG_PASSAGE.length);
            expect(reading.quote.hasMore).toBe(true);
            expect(quoteTextOf(reading.quote)).toBe(LL.patientSearch.quote({ text: LONG_PASSAGE.trim() }));
        });

        it('bolds the matched words regardless of case and accents, never the stop words', () => {
            const reading = passageDisplay.getSearchResultView(
                hitOf({ text: 'Il a parlé de Marc Aurel, puis de Marc Aurèle, longuement.' }),
                encounterOf('enc-1', encounterDate('06-24')),
                false,
                'Quand a t il parlé de marc Aurel ?',
            );

            expect(boldTextsOf(reading.quote)).toEqual(['parlé', 'Marc', 'Aurel', 'Marc', 'Aurèle']);
            expect(collapsedTextOf(reading.quote)).toBe(
                LL.patientSearch.quote({ text: 'Il a parlé de Marc Aurel, puis de Marc Aurèle, longuement.' }),
            );
        });
    });

    describe('getSearchResultListView', () => {
        it('counts passages and distinct encounters and offers the remaining ones', () => {
            const encounters = encounterMapOf([
                encounterOf('enc-1', encounterDate('06-24')),
                encounterOf('enc-2', encounterDate('11-04')),
            ]);
            const hits = [
                hitOf({ chunkId: 'chunk-1', encounterId: 'enc-1' }),
                hitOf({ chunkId: 'chunk-2', encounterId: 'enc-1' }),
                hitOf({ chunkId: 'chunk-3', encounterId: 'enc-2' }),
                hitOf({ chunkId: 'chunk-4', encounterId: 'enc-2' }),
                hitOf({ chunkId: 'chunk-5', encounterId: 'enc-2' }),
            ];
            const result = new SearchResultCollection(hits, 40, 2);

            const view = passageDisplay.getSearchResultListView(result, encounters);

            expect(view.title).toBe(
                LL.patientSearch.passageSummary({
                    passages: LL.patientSearch.nbPassagesMany({ count: 5 }),
                    encounters: LL.patientSearch.nbEncountersMany({ count: 2 }),
                }),
            );
            expect(view.periodLabel).toBe(
                LL.patientSearch.periodRange({
                    first: sentenceDateLabelOf(encounterDate('06-24')),
                    last: sentenceDateLabelOf(encounterDate('11-04')),
                }),
            );
            expect(view.passages).toHaveLength(5);
            expect(view.remainingLabel).toBe(LL.patientSearch.seeOtherPassages({ count: 2 }));
        });

        it('names the closest passages at the search cap, where the total is unknown', () => {
            const encounters = encounterMapOf([encounterOf('enc-1', encounterDate('06-24'))]);
            const hits = Array.from({ length: PatientSearchRequest.DEFAULT_TOP_K }, (_, index) =>
                hitOf({ chunkId: `chunk-${index}`, encounterId: 'enc-1' }),
            );

            const view = passageDisplay.getSearchResultListView(new SearchResultCollection(hits, 40, 1), encounters);

            expect(view.title).toBe(
                LL.patientSearch.closestPassages({ count: PatientSearchRequest.DEFAULT_TOP_K }),
            );
        });

        it('uses the singular remaining label when one passage is hidden', () => {
            const encounters = encounterMapOf([encounterOf('enc-1', encounterDate('06-24'))]);
            const hits = [1, 2, 3, 4].map((index) => hitOf({ chunkId: `chunk-${index}`, encounterId: 'enc-1' }));

            const view = passageDisplay.getSearchResultListView(new SearchResultCollection(hits, 4, 1), encounters);

            expect(view.remainingLabel).toBe(LL.patientSearch.seeOtherPassageOne());
            expect(view.periodLabel).toBe(
                LL.patientSearch.periodSingle({ date: sentenceDateLabelOf(encounterDate('06-24')) }),
            );
        });

        it('offers no remaining label when every passage fits', () => {
            const encounters = encounterMapOf([encounterOf('enc-1', encounterDate('06-24'))]);
            const hits = [hitOf({ chunkId: 'chunk-1', encounterId: 'enc-1' })];

            const view = passageDisplay.getSearchResultListView(new SearchResultCollection(hits, 1, 1), encounters);

            expect(view.remainingLabel).toBeNull();
            expect(view.title).toBe(
                LL.patientSearch.passageSummary({
                    passages: LL.patientSearch.nbPassagesOne(),
                    encounters: LL.patientSearch.nbEncountersOne(),
                }),
            );
        });

        it('leaves the period label null when no hit maps to a loaded encounter', () => {
            const view = passageDisplay.getSearchResultListView(new SearchResultCollection([hitOf({ chunkId: 'chunk-1', encounterId: 'enc-unknown' })], 1, 1),
                new Map(),
            );

            expect(view.periodLabel).toBeNull();
        });

        it('spells out the year on the period and the cards when the hits span several years', () => {
            const firstIso = `${ENCOUNTER_YEAR - 4}-06-24T10:00:00Z`;
            const lastIso = `${ENCOUNTER_YEAR - 2}-11-04T10:00:00Z`;
            const encounters = encounterMapOf([
                encounterOf('enc-1', firstIso),
                encounterOf('enc-2', lastIso),
            ]);
            const hits = [
                hitOf({ chunkId: 'chunk-1', encounterId: 'enc-1' }),
                hitOf({ chunkId: 'chunk-2', encounterId: 'enc-2' }),
            ];

            const view = passageDisplay.getSearchResultListView(new SearchResultCollection(hits, 2, 2),
                encounters,
            );

            expect(view.periodLabel).toBe(
                LL.patientSearch.periodRange({
                    first: sentenceLabel(dateLabelWithYearOf(firstIso)),
                    last: sentenceLabel(dateLabelWithYearOf(lastIso)),
                }),
            );
            expect(view.passages[0].dateLabel).toBe(dateLabelWithYearOf(firstIso));
            expect(view.passages[1].dateLabel).toBe(dateLabelWithYearOf(lastIso));
        });

        it('spells out the year when the hits leave the current year', () => {
            const lastYearIso = `${ENCOUNTER_YEAR - 1}-06-24T10:00:00Z`;
            const encounters = encounterMapOf([encounterOf('enc-1', lastYearIso)]);
            const hits = [hitOf({ chunkId: 'chunk-1', encounterId: 'enc-1' })];

            const view = passageDisplay.getSearchResultListView(new SearchResultCollection(hits, 1, 1),
                encounters,
            );

            expect(view.periodLabel).toBe(
                LL.patientSearch.periodSingle({ date: sentenceLabel(dateLabelWithYearOf(lastYearIso)) }),
            );
            expect(view.passages[0].dateLabel).toBe(dateLabelWithYearOf(lastYearIso));
        });
    });

    describe('getEvolutionView', () => {
        const encounters = encounterMapOf([
            encounterOf('enc-1', encounterDate('06-24')),
            encounterOf('enc-2', encounterDate('07-08')),
            encounterOf('enc-3', encounterDate('07-22')),
            encounterOf('enc-4', encounterDate('08-26')),
            encounterOf('enc-5', encounterDate('11-04')),
        ]);
        const NOTHING_EXPANDED: ReadonlySet<string> = new Set();

        it('titles the topic with its present and total encounter counts', () => {
            const result = new PatientEvolution(
                [
                    presenceOf('enc-1', [hitOf({ encounterId: 'enc-1' })]),
                    presenceOf('enc-5', [hitOf({ encounterId: 'enc-5' })]),
                ],
                2,
                5,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.title).toBe(LL.patientSearch.evolutionTitleMany({ present: 2, total: 5 }));
        });

        it('uses the singular title for one present encounter', () => {
            const result = new PatientEvolution([presenceOf('enc-1', [hitOf({ encounterId: 'enc-1' })])], 1, 12);

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.title).toBe(LL.patientSearch.evolutionTitleOne({ total: 12 }));
        });

        it('states the first and last mention between two present dates', () => {
            const result = new PatientEvolution(
                [
                    presenceOf('enc-1', [hitOf({ encounterId: 'enc-1' })]),
                    presenceOf('enc-5', [hitOf({ encounterId: 'enc-5' })]),
                ],
                2,
                5,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.firstLastLabel).toBe(
                LL.patientSearch.firstLastMention({
                    first: sentenceDateLabelOf(encounterDate('06-24')),
                    last: sentenceDateLabelOf(encounterDate('11-04')),
                }),
            );
        });

        it('labels the first and last mention with the same dates as the passages period', () => {
            const hits = [
                hitOf({ chunkId: 'chunk-1', encounterId: 'enc-1' }),
                hitOf({ chunkId: 'chunk-2', encounterId: 'enc-5' }),
            ];
            const passages = passageDisplay.getSearchResultListView(new SearchResultCollection(hits, 2, 5), encounters);
            const result = new PatientEvolution(
                [
                    presenceOf('enc-1', [hits[0] as SearchResult]),
                    presenceOf('enc-2', []),
                    presenceOf('enc-3', []),
                    presenceOf('enc-4', []),
                    presenceOf('enc-5', [hits[1] as SearchResult]),
                ],
                5,
                5,
            );

            const evolution = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(passages.periodLabel).toBe(
                LL.patientSearch.periodRange({
                    first: sentenceDateLabelOf(encounterDate('06-24')),
                    last: sentenceDateLabelOf(encounterDate('11-04')),
                }),
            );
            expect(evolution.firstLastLabel).toBe(
                LL.patientSearch.firstLastMention({
                    first: sentenceDateLabelOf(encounterDate('06-24')),
                    last: sentenceDateLabelOf(encounterDate('11-04')),
                }),
            );
        });

        it('states a single mention when every presence shares the same date', () => {
            const result = new PatientEvolution([presenceOf('enc-1', [hitOf({ encounterId: 'enc-1' })])], 1, 5);

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.firstLastLabel).toBe(
                LL.patientSearch.singleMention({ date: sentenceDateLabelOf(encounterDate('06-24')) }),
            );
        });

        it('leaves the first and last mention null without any present encounter', () => {
            const result = new PatientEvolution([presenceOf('enc-1', [])], 1, 1);

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.firstLastLabel).toBeNull();
        });

        it('lists present rows with their passage and folds consecutive absences into one row', () => {
            const result = new PatientEvolution(
                [
                    presenceOf('enc-1', []),
                    presenceOf('enc-2', []),
                    presenceOf('enc-3', [
                        hitOf({ encounterId: 'enc-3', chunkId: 'chunk-best' }),
                        hitOf({ encounterId: 'enc-3', chunkId: 'chunk-other' }),
                    ]),
                    presenceOf('enc-4', []),
                ],
                4,
                5,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.entries).toHaveLength(3);
            expect(view.entries[0].id).toBe('absent-enc-1-enc-2');
            expect(view.entries[0].kind).toBe(EvolutionEntryKind.AbsentGroup);
            expect(view.entries[0].encounterId).toBeNull();
            expect(view.entries[0].dateLabel).toBe(
                LL.patientSearch.absentRange({
                    first: dateLabelOf(encounterDate('06-24')),
                    last: dateLabelOf(encounterDate('07-08')),
                }),
            );
            expect(view.entries[0].statusLabel).toBe(LL.patientSearch.absentMany({ count: 2 }));
            expect(view.entries[1].id).toBe('enc-3');
            expect(view.entries[1].kind).toBe(EvolutionEntryKind.Present);
            expect(view.entries[1].encounterId).toBe('enc-3');
            expect(view.entries[1].passages.map((passage) => passage.target.chunkId)).toEqual(['chunk-best']);
            expect(view.entries[1].passageCountLabel).toBe(LL.patientSearch.seePassages({ count: 2 }));
            expect(view.entries[2].id).toBe('enc-4');
            expect(view.entries[2].kind).toBe(EvolutionEntryKind.AbsentSingle);
            expect(view.entries[2].encounterId).toBe('enc-4');
            expect(view.entries[2].dateLabel).toBe(dateLabelOf(encounterDate('08-26')));
            expect(view.entries[2].statusLabel).toBe(LL.patientSearch.absentOne());
        });

        it('folds a single absence without neighbors and omits the passage count label for one passage', () => {
            const result = new PatientEvolution(
                [presenceOf('enc-1', []), presenceOf('enc-2', [hitOf({ encounterId: 'enc-2' })])],
                2,
                2,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.entries[0].kind).toBe(EvolutionEntryKind.AbsentSingle);
            expect(view.entries[0].statusLabel).toBe(LL.patientSearch.absentOne());
            expect(view.entries[1].passageCountLabel).toBeNull();
        });

        it('reads an encounter that is not indexed as not ready, never as absent', () => {
            const result = new PatientEvolution(
                [presenceOf('enc-1', []), presenceOf('enc-2', [], false), presenceOf('enc-3', [])],
                2,
                3,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.entries.map((entry) => entry.kind)).toEqual([
                EvolutionEntryKind.AbsentSingle,
                EvolutionEntryKind.NotReady,
                EvolutionEntryKind.AbsentSingle,
            ]);
            expect(view.entries[1].dateLabel).toBe(dateLabelOf(encounterDate('07-08')));
            expect(view.entries[1].statusLabel).toBe(LL.patientSearch.notReady());
        });

        it('shows the closest passage with the count of the others while the row stays folded', () => {
            const hits = [
                hitOf({ encounterId: 'enc-1', chunkId: 'chunk-a' }),
                hitOf({ encounterId: 'enc-1', chunkId: 'chunk-b' }),
            ];
            const result = new PatientEvolution([presenceOf('enc-1', hits)], 1, 1);

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED);

            expect(view.entries[0].passages.map((passage) => passage.target.chunkId)).toEqual(['chunk-a']);
            expect(view.entries[0].passageCountLabel).toBe(LL.patientSearch.seePassages({ count: 2 }));
        });

        it('lists every relevant passage of an opened encounter without its count action', () => {
            const hits = [
                hitOf({ encounterId: 'enc-1', chunkId: 'chunk-a' }),
                hitOf({ encounterId: 'enc-1', chunkId: 'chunk-b' }),
            ];
            const result = new PatientEvolution([presenceOf('enc-1', hits)], 1, 1);

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Set(['enc-1']));

            expect(view.entries[0].passages.map((passage) => passage.target.chunkId)).toEqual(['chunk-a', 'chunk-b']);
            expect(view.entries[0].passageCountLabel).toBeNull();
        });

        it('bolds the matched words in the evolution passages too', () => {
            const result = new PatientEvolution(
                [
                    presenceOf('enc-1', [
                        hitOf({ encounterId: 'enc-1', text: 'Son nom, Marc Aurèle, est revenu.' }),
                    ]),
                ],
                1,
                1,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, NOTHING_EXPANDED, 'marc aurel');

            expect(boldTextsOf(view.entries[0].passages[0].quote)).toEqual(['Marc', 'Aurèle']);
        });

        it('keeps an empty date label when an absence maps to no loaded encounter', () => {
            const result = new PatientEvolution([presenceOf('enc-missing', [])], 1, 1);

            const view = evolutionDisplay.getEvolutionView(result, new Map(), NOTHING_EXPANDED);

            expect(view.entries[0].dateLabel).toBe('');
        });
    });

    describe('secondary notices', () => {
        it('describes the empty state without mentioning the summaries', () => {
            const view = noticeDisplay.getEmptyView();

            expect(view.kind).toBe(PatientSearchViewKind.Notice);
            expect(view.noticeKind).toBe(NoticeKind.Empty);
            expect(view.title).toBe(LL.patientSearch.emptyTitle());
            expect(view.body).toBe(LL.patientSearch.emptyBody());
            expect(view.actionLabel).toBeNull();
        });

        it('names the failure for the load screen', () => {
            expect(noticeDisplay.getFailureTitle()).toBe(LL.patientSearch.failureTitle());
        });

        it('describes the preparation line shown while the index is built', () => {
            const view = noticeDisplay.getPreparingNotice();

            expect(view.label).toBe(LL.patientSearch.preparing());
            expect(view.isInProgress).toBe(true);
        });

        it('offers a retry action on failure', () => {
            const view = noticeDisplay.getFailureView();

            expect(view.noticeKind).toBe(NoticeKind.Failure);
            expect(view.title).toBe(LL.patientSearch.failureTitle());
            expect(view.body).toBe(LL.patientSearch.failureBody());
            expect(view.actionLabel).toBe(LL.shell.retry());
        });

        it('leads to the models when the embedding model is unavailable', () => {
            const view = noticeDisplay.getModelUnavailableView();

            expect(view.noticeKind).toBe(NoticeKind.ModelUnavailable);
            expect(view.title).toBe(LL.patientSearch.modelUnavailableTitle());
            expect(view.body).toBe(LL.patientSearch.modelUnavailableBody());
            expect(view.actionLabel).toBe(LL.patientSearch.openModels());
        });
    });
});
