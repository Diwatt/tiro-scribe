import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, SpeechTurn } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterThemePresence,
    EvolutionSearchResult,
    PatientIndexPreparation,
    TranscriptSearchHit,
    TranscriptSearchRequest,
    TranscriptSearchResult,
} from '@/Retrieval';
import { EvolutionEntryKind } from '@/ViewModel/PatientSearch/Value/EvolutionEntryKind';
import { NoticeKind } from '@/ViewModel/PatientSearch/Value/NoticeKind';
import { PatientSearchViewKind } from '@/ViewModel/PatientSearch/Value/PatientSearchViewKind';
import type { ThemeFormatter } from '@/ViewModel/PatientSearch/ThemeFormatter';
import { StartFormatter } from '@/ViewModel/PatientSearch/StartFormatter';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import { EvolutionFormatter } from '@/ViewModel/PatientSearch/EvolutionFormatter';
import { NoticeFormatter } from '@/ViewModel/PatientSearch/NoticeFormatter';
import { PassageFormatter } from '@/ViewModel/PatientSearch/PassageFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const dateFormatter = new DateFormatter(localization);
const startDisplay = new StartFormatter(localization, dateFormatter, { getSection: () => null } as unknown as ThemeFormatter);
const passageDisplay = new PassageFormatter(localization, dateFormatter);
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
): TranscriptSearchHit =>
    new TranscriptSearchHit(
        options.chunkId ?? 'chunk-1',
        options.encounterId ?? 'enc-1',
        'patient-1',
        options.startMs ?? 134_000,
        (options.startMs ?? 134_000) + 5_000,
        options.text ?? 'We met on Sunday, it was tense.',
        options.speakerLabel ?? 'patient',
        options.isExactMatch ?? true,
        0.8,
        0.03,
    );

const presenceOf = (
    encounterId: string,
    isPresent: boolean,
    options: { bestHit?: TranscriptSearchHit | null; nbPassagesAboveThreshold?: number; isIndexed?: boolean } = {},
): EncounterThemePresence =>
    new EncounterThemePresence(
        encounterId,
        options.isIndexed ?? true,
        0.7,
        isPresent,
        options.bestHit ?? null,
        options.nbPassagesAboveThreshold ?? 0,
    );

describe('PatientSearchFormatters', () => {
    describe('getStartView', () => {
        it('titles the screen and subtitles with the earliest encounter date', () => {
            const view = startDisplay.getStartView([
                encounterOf('enc-new', encounterDate('11-04')),
                encounterOf('enc-old', encounterDate('05-27')),
            ]);

            expect(view.kind).toBe(PatientSearchViewKind.Start);
            expect(view.title).toBe(LL.subjectSearch.title());
            expect(view.subtitle).toBe(
                LL.subjectSearch.subtitleMany({ count: 2, date: dateLabelOf(encounterDate('05-27')) }),
            );
            expect(view.suggestionsLabel).toBe(LL.subjectSearch.suggestions());
            expect(view.suggestions).toEqual([
                LL.subjectSearch.suggestionSleep(),
                LL.subjectSearch.suggestionWork(),
                LL.subjectSearch.suggestionFamily(),
            ]);
            expect(view.privacyNote).toBe(LL.subjectSearch.privacyNote());
        });

        it('uses the singular subtitle for one encounter', () => {
            const view = startDisplay.getStartView([encounterOf('enc-1', encounterDate('05-27'))]);

            expect(view.subtitle).toBe(
                LL.subjectSearch.subtitleOne({ date: dateLabelOf(encounterDate('05-27')) }),
            );
        });

        it('spells out the year when the encounters span several years', () => {
            const firstIso = `${ENCOUNTER_YEAR - 1}-05-27T10:00:00Z`;
            const view = startDisplay.getStartView([
                encounterOf('enc-new', encounterDate('11-04')),
                encounterOf('enc-old', firstIso),
            ]);

            expect(view.subtitle).toBe(
                LL.subjectSearch.subtitleMany({ count: 2, date: dateLabelWithYearOf(firstIso) }),
            );
        });

        it('uses the empty subtitle without any encounter', () => {
            const view = startDisplay.getStartView([]);

            expect(view.subtitle).toBe(LL.subjectSearch.subtitleEmpty());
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

            expect(notice?.label).toBe(LL.subjectSearch.partialMany({ ready: 9, total: 12 }));
            expect(notice?.isInProgress).toBe(false);
        });

        it('uses the singular label for one ready encounter', () => {
            const notice = noticeDisplay.getPreparationNotice(new PatientIndexPreparation(true, 1, 12));

            expect(notice?.label).toBe(LL.subjectSearch.partialOne({ total: 12 }));
        });
    });

    describe('getPassageView', () => {
        it('maps a patient hit with date, speaker, timestamp, exact badge and open label', () => {
            const encounter = encounterOf('enc-1', encounterDate('06-24'));

            const reading = passageDisplay.getPassageView(hitOf(), encounter);

            expect(reading.chunkId).toBe('chunk-1');
            expect(reading.encounterId).toBe('enc-1');
            expect(reading.startMs).toBe(134_000);
            expect(reading.dateLabel).toBe(dateLabelOf(encounterDate('06-24')));
            expect(reading.speakerLabel).toBe(LL.encounter.patient());
            expect(reading.quote).toBe(LL.subjectSearch.quote({ text: 'We met on Sunday, it was tense.' }));
            expect(reading.badgeLabel).toBe(LL.subjectSearch.exactMatch());
            expect(reading.isExactMatch).toBe(true);
            expect(reading.openLabel).toBe(LL.subjectSearch.openAt({ time: '02:14' }));
        });

        it('marks a therapist phonetic hit as a close meaning without exact match', () => {
            const reading = passageDisplay.getPassageView(
                hitOf({
                    speakerLabel: SpeechTurn.THERAPIST_SPEAKER_LABEL,
                    isExactMatch: false,
                }),
                encounterOf('enc-1', encounterDate('06-24')),
            );

            expect(reading.speakerLabel).toBe(LL.encounter.you());
            expect(reading.badgeLabel).toBe(LL.subjectSearch.nearMeaning());
            expect(reading.isExactMatch).toBe(false);
        });

        it('leaves the date label empty when the encounter is missing', () => {
            const reading = passageDisplay.getPassageView(hitOf(), null);

            expect(reading.dateLabel).toBe('');
        });

        it('names each voice of a passage held by two voices and merges the consecutive turns of one', () => {
            const reading = passageDisplay.getPassageView(
                hitOf({ text: 'T: How did the week go?\nP: Rather well.\nP: I slept better.\nT: Good.' }),
                encounterOf('enc-1', encounterDate('06-24')),
            );

            expect(reading.speakerLabel).toBeNull();
            expect(reading.quote).toBe(
                [
                    LL.subjectSearch.voicedQuote({ speaker: LL.encounter.you(), text: 'How did the week go?' }),
                    LL.subjectSearch.voicedQuote({
                        speaker: LL.encounter.patient(),
                        text: 'Rather well. I slept better.',
                    }),
                    LL.subjectSearch.voicedQuote({ speaker: LL.encounter.you(), text: 'Good.' }),
                ].join('\n'),
            );
        });

        it('keeps a prefixed single turn without its prefix', () => {
            const reading = passageDisplay.getPassageView(
                hitOf({ text: 'P: I slept better.' }),
                encounterOf('enc-1', encounterDate('06-24')),
            );

            expect(reading.speakerLabel).toBe(LL.encounter.patient());
            expect(reading.quote).toBe(LL.subjectSearch.quote({ text: 'I slept better.' }));
        });

        it('keeps an empty quote for a passage without words', () => {
            const reading = passageDisplay.getPassageView(
                hitOf({ text: 'P: \n' }),
                encounterOf('enc-1', encounterDate('06-24')),
            );

            expect(reading.quote).toBe(LL.subjectSearch.quote({ text: '' }));
        });
    });

    describe('getPassagesView', () => {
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
            const result = new TranscriptSearchResult(hits, 40, 2);

            const view = passageDisplay.getPassagesView(result, encounters);

            expect(view.title).toBe(
                LL.subjectSearch.passageSummary({
                    passages: LL.subjectSearch.nbPassagesMany({ count: 5 }),
                    encounters: LL.subjectSearch.nbEncountersMany({ count: 2 }),
                }),
            );
            expect(view.periodLabel).toBe(
                LL.subjectSearch.periodRange({
                    first: sentenceDateLabelOf(encounterDate('06-24')),
                    last: sentenceDateLabelOf(encounterDate('11-04')),
                }),
            );
            expect(view.passages).toHaveLength(5);
            expect(view.remainingLabel).toBe(LL.subjectSearch.seeOtherPassages({ count: 2 }));
        });

        it('names the closest passages at the search cap, where the total is unknown', () => {
            const encounters = encounterMapOf([encounterOf('enc-1', encounterDate('06-24'))]);
            const hits = Array.from({ length: TranscriptSearchRequest.DEFAULT_TOP_K }, (_, index) =>
                hitOf({ chunkId: `chunk-${index}`, encounterId: 'enc-1' }),
            );

            const view = passageDisplay.getPassagesView(new TranscriptSearchResult(hits, 40, 1), encounters);

            expect(view.title).toBe(
                LL.subjectSearch.closestPassages({ count: TranscriptSearchRequest.DEFAULT_TOP_K }),
            );
        });

        it('uses the singular remaining label when one passage is hidden', () => {
            const encounters = encounterMapOf([encounterOf('enc-1', encounterDate('06-24'))]);
            const hits = [1, 2, 3, 4].map((index) => hitOf({ chunkId: `chunk-${index}`, encounterId: 'enc-1' }));

            const view = passageDisplay.getPassagesView(new TranscriptSearchResult(hits, 4, 1), encounters);

            expect(view.remainingLabel).toBe(LL.subjectSearch.seeOtherPassageOne());
            expect(view.periodLabel).toBe(
                LL.subjectSearch.periodSingle({ date: sentenceDateLabelOf(encounterDate('06-24')) }),
            );
        });

        it('offers no remaining label when every passage fits', () => {
            const encounters = encounterMapOf([encounterOf('enc-1', encounterDate('06-24'))]);
            const hits = [hitOf({ chunkId: 'chunk-1', encounterId: 'enc-1' })];

            const view = passageDisplay.getPassagesView(new TranscriptSearchResult(hits, 1, 1), encounters);

            expect(view.remainingLabel).toBeNull();
            expect(view.title).toBe(
                LL.subjectSearch.passageSummary({
                    passages: LL.subjectSearch.nbPassagesOne(),
                    encounters: LL.subjectSearch.nbEncountersOne(),
                }),
            );
        });

        it('leaves the period label null when no hit maps to a loaded encounter', () => {
            const view = passageDisplay.getPassagesView(new TranscriptSearchResult([hitOf({ chunkId: 'chunk-1', encounterId: 'enc-unknown' })], 1, 1),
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

            const view = passageDisplay.getPassagesView(new TranscriptSearchResult(hits, 2, 2),
                encounters,
            );

            expect(view.periodLabel).toBe(
                LL.subjectSearch.periodRange({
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

            const view = passageDisplay.getPassagesView(new TranscriptSearchResult(hits, 1, 1),
                encounters,
            );

            expect(view.periodLabel).toBe(
                LL.subjectSearch.periodSingle({ date: sentenceLabel(dateLabelWithYearOf(lastYearIso)) }),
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

        it('titles the topic with its present and total encounter counts', () => {
            const result = new EvolutionSearchResult(
                [
                    presenceOf('enc-1', true, { bestHit: hitOf({ encounterId: 'enc-1' }), nbPassagesAboveThreshold: 1 }),
                    presenceOf('enc-5', true, { bestHit: hitOf({ encounterId: 'enc-5' }), nbPassagesAboveThreshold: 1 }),
                ],
                2,
                5,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.title).toBe(LL.subjectSearch.evolutionTitleMany({ present: 2, total: 5 }));
        });

        it('uses the singular title for one present encounter', () => {
            const result = new EvolutionSearchResult([presenceOf('enc-1', true)], 1, 12);

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.title).toBe(LL.subjectSearch.evolutionTitleOne({ total: 12 }));
        });

        it('states the first and last mention between two present dates', () => {
            const result = new EvolutionSearchResult(
                [
                    presenceOf('enc-1', true, { bestHit: hitOf({ encounterId: 'enc-1' }) }),
                    presenceOf('enc-5', true, { bestHit: hitOf({ encounterId: 'enc-5' }) }),
                ],
                2,
                5,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.firstLastLabel).toBe(
                LL.subjectSearch.firstLastMention({
                    first: sentenceDateLabelOf(encounterDate('06-24')),
                    last: sentenceDateLabelOf(encounterDate('11-04')),
                }),
            );
        });

        it('states a single mention when every presence shares the same date', () => {
            const result = new EvolutionSearchResult(
                [
                    presenceOf('enc-1', true, {
                        bestHit: hitOf({ encounterId: 'enc-1' }),
                        nbPassagesAboveThreshold: 1,
                    }),
                ],
                1,
                5,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.firstLastLabel).toBe(
                LL.subjectSearch.singleMention({ date: sentenceDateLabelOf(encounterDate('06-24')) }),
            );
        });

        it('leaves the first and last mention null without any present encounter', () => {
            const result = new EvolutionSearchResult([presenceOf('enc-1', false)], 1, 1);

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.firstLastLabel).toBeNull();
        });

        it('lists present rows with their passage and folds consecutive absences into one row', () => {
            const result = new EvolutionSearchResult(
                [
                    presenceOf('enc-1', false),
                    presenceOf('enc-2', false),
                    presenceOf('enc-3', true, {
                        bestHit: hitOf({ encounterId: 'enc-3', chunkId: 'chunk-best' }),
                        nbPassagesAboveThreshold: 2,
                    }),
                    presenceOf('enc-4', false),
                ],
                4,
                5,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.entries).toHaveLength(3);
            expect(view.entries[0].id).toBe('absent-enc-1-enc-2');
            expect(view.entries[0].kind).toBe(EvolutionEntryKind.AbsentGroup);
            expect(view.entries[0].encounterId).toBeNull();
            expect(view.entries[0].dateLabel).toBe(
                LL.subjectSearch.absentRange({
                    first: dateLabelOf(encounterDate('06-24')),
                    last: dateLabelOf(encounterDate('07-08')),
                }),
            );
            expect(view.entries[0].statusLabel).toBe(LL.subjectSearch.absentMany({ count: 2 }));
            expect(view.entries[1].id).toBe('enc-3');
            expect(view.entries[1].kind).toBe(EvolutionEntryKind.Present);
            expect(view.entries[1].encounterId).toBe('enc-3');
            expect(view.entries[1].passages.map((passage) => passage.chunkId)).toEqual(['chunk-best']);
            expect(view.entries[1].passageCountLabel).toBe(LL.subjectSearch.seePassages({ count: 2 }));
            expect(view.entries[2].id).toBe('enc-4');
            expect(view.entries[2].kind).toBe(EvolutionEntryKind.AbsentSingle);
            expect(view.entries[2].encounterId).toBe('enc-4');
            expect(view.entries[2].dateLabel).toBe(dateLabelOf(encounterDate('08-26')));
            expect(view.entries[2].statusLabel).toBe(LL.subjectSearch.absentOne());
        });

        it('folds a single absence without neighbors and omits the passage count label for one passage', () => {
            const result = new EvolutionSearchResult(
                [
                    presenceOf('enc-1', false),
                    presenceOf('enc-2', true, {
                        bestHit: hitOf({ encounterId: 'enc-2' }),
                        nbPassagesAboveThreshold: 1,
                    }),
                ],
                2,
                2,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.entries[0].kind).toBe(EvolutionEntryKind.AbsentSingle);
            expect(view.entries[0].statusLabel).toBe(LL.subjectSearch.absentOne());
            expect(view.entries[1].passageCountLabel).toBeNull();
        });

        it('leaves the passage empty when a present encounter carries no best hit', () => {
            const result = new EvolutionSearchResult([presenceOf('enc-1', true)], 1, 1);

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.entries[0].kind).toBe(EvolutionEntryKind.Present);
            expect(view.entries[0].passages).toEqual([]);
        });

        it('reads an encounter that is not indexed as not ready, never as absent', () => {
            const result = new EvolutionSearchResult(
                [
                    presenceOf('enc-1', false),
                    presenceOf('enc-2', false, { isIndexed: false }),
                    presenceOf('enc-3', false),
                ],
                2,
                3,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map());

            expect(view.entries.map((entry) => entry.kind)).toEqual([
                EvolutionEntryKind.AbsentSingle,
                EvolutionEntryKind.NotReady,
                EvolutionEntryKind.AbsentSingle,
            ]);
            expect(view.entries[1].dateLabel).toBe(dateLabelOf(encounterDate('07-08')));
            expect(view.entries[1].statusLabel).toBe(LL.subjectSearch.notReady());
        });

        it('lists every passage of an opened encounter without its count action', () => {
            const openedHits = [
                hitOf({ encounterId: 'enc-1', chunkId: 'chunk-a' }),
                hitOf({ encounterId: 'enc-1', chunkId: 'chunk-b' }),
            ];
            const result = new EvolutionSearchResult(
                [presenceOf('enc-1', true, { bestHit: openedHits[0], nbPassagesAboveThreshold: 2 })],
                1,
                1,
            );

            const view = evolutionDisplay.getEvolutionView(result, encounters, new Map([['enc-1', openedHits]]));

            expect(view.entries[0].passages.map((passage) => passage.chunkId)).toEqual(['chunk-a', 'chunk-b']);
            expect(view.entries[0].passageCountLabel).toBeNull();
        });

        it('keeps an empty date label when an absence maps to no loaded encounter', () => {
            const result = new EvolutionSearchResult([presenceOf('enc-missing', false)], 1, 1);

            const view = evolutionDisplay.getEvolutionView(result, new Map(), new Map());

            expect(view.entries[0].dateLabel).toBe('');
        });
    });

    describe('secondary notices', () => {
        it('describes the empty state without mentioning the summaries', () => {
            const view = noticeDisplay.getEmptyView();

            expect(view.kind).toBe(PatientSearchViewKind.Notice);
            expect(view.noticeKind).toBe(NoticeKind.Empty);
            expect(view.title).toBe(LL.subjectSearch.emptyTitle());
            expect(view.body).toBe(LL.subjectSearch.emptyBody());
            expect(view.actionLabel).toBeNull();
        });

        it('names the failure for the load screen', () => {
            expect(noticeDisplay.getFailureTitle()).toBe(LL.subjectSearch.failureTitle());
        });

        it('describes the preparation line shown while the index is built', () => {
            const view = noticeDisplay.getPreparingNotice();

            expect(view.label).toBe(LL.subjectSearch.preparing());
            expect(view.isInProgress).toBe(true);
        });

        it('offers a retry action on failure', () => {
            const view = noticeDisplay.getFailureView();

            expect(view.noticeKind).toBe(NoticeKind.Failure);
            expect(view.title).toBe(LL.subjectSearch.failureTitle());
            expect(view.body).toBe(LL.subjectSearch.failureBody());
            expect(view.actionLabel).toBe(LL.shell.retry());
        });

        it('leads to the models when the embedding model is unavailable', () => {
            const view = noticeDisplay.getModelUnavailableView();

            expect(view.noticeKind).toBe(NoticeKind.ModelUnavailable);
            expect(view.title).toBe(LL.subjectSearch.modelUnavailableTitle());
            expect(view.body).toBe(LL.subjectSearch.modelUnavailableBody());
            expect(view.actionLabel).toBe(LL.subjectSearch.openModels());
        });
    });
});
