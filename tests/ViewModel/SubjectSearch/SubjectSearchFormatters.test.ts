import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, SpeechTurn } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterThemePresence,
    EvolutionSearchResult,
    SubjectIndexPreparation,
    TranscriptSearchHit,
    TranscriptSearchResult,
} from '@/Retrieval';
import { SubjectEvolutionEntryKind } from '@/ViewModel/SubjectSearch/Value/SubjectEvolutionEntryKind';
import { SubjectNoticeKind } from '@/ViewModel/SubjectSearch/Value/SubjectNoticeKind';
import { SubjectSearchViewKind } from '@/ViewModel/SubjectSearch/Value/SubjectSearchViewKind';
import { SubjectAskFormatter } from '@/ViewModel/SubjectSearch/SubjectAskFormatter';
import { SubjectDateFormatter } from '@/ViewModel/SubjectSearch/SubjectDateFormatter';
import { SubjectEvolutionFormatter } from '@/ViewModel/SubjectSearch/SubjectEvolutionFormatter';
import { SubjectNoticeFormatter } from '@/ViewModel/SubjectSearch/SubjectNoticeFormatter';
import { SubjectPassageFormatter } from '@/ViewModel/SubjectSearch/SubjectPassageFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const dateFormatter = new SubjectDateFormatter(localization);
const askDisplay = new SubjectAskFormatter(localization, dateFormatter);
const passageDisplay = new SubjectPassageFormatter(localization, dateFormatter);
const evolutionDisplay = new SubjectEvolutionFormatter(localization, dateFormatter, passageDisplay);
const noticeDisplay = new SubjectNoticeFormatter(localization);

const encounterOf = (uuid: string, iso: string): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid,
        patientId: 'patient-1',
        createdAt: dayjs.utc(iso),
    });

const encounterMapOf = (encounters: readonly Encounter[]): ReadonlyMap<string, Encounter> =>
    new Map(encounters.map((encounter) => [encounter.getUuid(), encounter] as const));

const dateLabelOf = (iso: string): string =>
    dayjs.utc(iso).local().format(LL.patientList.dateFormat());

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

describe('SubjectSearchFormatters', () => {
    describe('getAskView', () => {
        it('titles the screen and subtitles with the earliest encounter date', () => {
            const view = askDisplay.getAskView([
                encounterOf('enc-new', '2026-11-04T10:00:00Z'),
                encounterOf('enc-old', '2026-05-27T10:00:00Z'),
            ]);

            expect(view.kind).toBe(SubjectSearchViewKind.Ask);
            expect(view.title).toBe(LL.subjectSearch.title());
            expect(view.subtitle).toBe(
                LL.subjectSearch.subtitleMany({ count: 2, date: dateLabelOf('2026-05-27T10:00:00Z') }),
            );
            expect(view.placeholder).toBe(LL.subjectSearch.placeholder());
            expect(view.examples).toEqual([
                LL.subjectSearch.exampleSleep(),
                LL.subjectSearch.exampleLastTime(),
            ]);
            expect(view.examplesLabel).toBe(LL.subjectSearch.examples());
            expect(view.searchActionLabel).toBe(LL.subjectSearch.searchAction());
            expect(view.privacyNote).toBe(LL.subjectSearch.privacyNote());
        });

        it('uses the singular subtitle for one encounter', () => {
            const view = askDisplay.getAskView([encounterOf('enc-1', '2026-05-27T10:00:00Z')]);

            expect(view.subtitle).toBe(
                LL.subjectSearch.subtitleOne({ date: dateLabelOf('2026-05-27T10:00:00Z') }),
            );
        });

        it('uses the empty subtitle without any encounter', () => {
            const view = askDisplay.getAskView([]);

            expect(view.subtitle).toBe(LL.subjectSearch.subtitleEmpty());
        });
    });

    describe('getPreparationNotice', () => {
        it('hides the notice when the embedding model is unavailable', () => {
            expect(noticeDisplay.getPreparationNotice(new SubjectIndexPreparation(false, 0, 12))).toBeNull();
        });

        it('hides the notice when every encounter is indexed', () => {
            expect(noticeDisplay.getPreparationNotice(new SubjectIndexPreparation(true, 12, 12))).toBeNull();
        });

        it('shows how many encounters are ready and how many remain', () => {
            const notice = noticeDisplay.getPreparationNotice(new SubjectIndexPreparation(true, 9, 12));

            expect(notice?.title).toBe(LL.subjectSearch.readyMany({ ready: 9, total: 12 }));
            expect(notice?.body).toBe(LL.subjectSearch.readyDetailMany({ remaining: 3 }));
        });

        it('uses the singular ready title for one ready encounter', () => {
            const notice = noticeDisplay.getPreparationNotice(new SubjectIndexPreparation(true, 1, 12));

            expect(notice?.title).toBe(LL.subjectSearch.readyOne({ total: 12 }));
        });

        it('uses the singular remaining sentence when one encounter remains', () => {
            const notice = noticeDisplay.getPreparationNotice(new SubjectIndexPreparation(true, 11, 12));

            expect(notice?.body).toBe(LL.subjectSearch.readyDetailOne());
        });
    });

    describe('getPassageView', () => {
        it('maps a patient hit with date, speaker, timestamp, exact badge and open label', () => {
            const encounter = encounterOf('enc-1', '2026-06-24T10:00:00Z');

            const reading = passageDisplay.getPassageView(hitOf(), encounter);

            expect(reading.chunkId).toBe('chunk-1');
            expect(reading.encounterId).toBe('enc-1');
            expect(reading.startMs).toBe(134_000);
            expect(reading.dateLabel).toBe(dateLabelOf('2026-06-24T10:00:00Z'));
            expect(reading.speakerLabel).toBe(LL.encounter.patient());
            expect(reading.quote).toBe('We met on Sunday, it was tense.');
            expect(reading.timestampLabel).toBe('02:14');
            expect(reading.badgeLabel).toBe(LL.subjectSearch.exactMatch());
            expect(reading.isExactMatch).toBe(true);
            expect(reading.openLabel).toBe(LL.subjectSearch.openInEncounter());
        });

        it('marks a therapist phonetic hit as a close meaning without exact match', () => {
            const reading = passageDisplay.getPassageView(
                hitOf({
                    speakerLabel: SpeechTurn.THERAPIST_SPEAKER_LABEL,
                    isExactMatch: false,
                }),
                encounterOf('enc-1', '2026-06-24T10:00:00Z'),
            );

            expect(reading.speakerLabel).toBe(LL.encounter.you());
            expect(reading.badgeLabel).toBe(LL.subjectSearch.nearMeaning());
            expect(reading.isExactMatch).toBe(false);
        });

        it('leaves the date label empty when the encounter is missing', () => {
            const reading = passageDisplay.getPassageView(hitOf(), null);

            expect(reading.dateLabel).toBe('');
        });
    });

    describe('getPassagesView', () => {
        it('counts passages and distinct encounters and offers the remaining ones', () => {
            const encounters = encounterMapOf([
                encounterOf('enc-1', '2026-06-24T10:00:00Z'),
                encounterOf('enc-2', '2026-11-04T10:00:00Z'),
            ]);
            const hits = [
                hitOf({ chunkId: 'chunk-1', encounterId: 'enc-1' }),
                hitOf({ chunkId: 'chunk-2', encounterId: 'enc-1' }),
                hitOf({ chunkId: 'chunk-3', encounterId: 'enc-2' }),
                hitOf({ chunkId: 'chunk-4', encounterId: 'enc-2' }),
                hitOf({ chunkId: 'chunk-5', encounterId: 'enc-2' }),
            ];
            const result = new TranscriptSearchResult(hits, 40, 2);

            const view = passageDisplay.getPassagesView('their sister', result, encounters);

            expect(view.kind).toBe(SubjectSearchViewKind.Passages);
            expect(view.question).toBe('their sister');
            expect(view.summary).toBe(
                LL.subjectSearch.passageSummary({
                    passages: LL.subjectSearch.nbPassagesMany({ count: 5 }),
                    encounters: LL.subjectSearch.nbEncountersMany({ count: 2 }),
                }),
            );
            expect(view.periodLabel).toBe(
                LL.subjectSearch.periodRange({
                    first: dateLabelOf('2026-06-24T10:00:00Z'),
                    last: dateLabelOf('2026-11-04T10:00:00Z'),
                }),
            );
            expect(view.intro).toBe(LL.subjectSearch.passageIntro());
            expect(view.passages).toHaveLength(5);
            expect(view.remainingLabel).toBe(LL.subjectSearch.seeOtherPassages({ count: 2 }));
            expect(view.evolutionLabel).toBe(LL.subjectSearch.evolutionAction());
            expect(view.privacyNote).toBe(LL.subjectSearch.passagePrivacyNote());
        });

        it('uses the singular remaining label when one passage is hidden', () => {
            const encounters = encounterMapOf([encounterOf('enc-1', '2026-06-24T10:00:00Z')]);
            const hits = [1, 2, 3, 4].map((index) => hitOf({ chunkId: `chunk-${index}`, encounterId: 'enc-1' }));

            const view = passageDisplay.getPassagesView('sleep', new TranscriptSearchResult(hits, 4, 1), encounters);

            expect(view.remainingLabel).toBe(LL.subjectSearch.seeOtherPassageOne());
            expect(view.periodLabel).toBe(
                LL.subjectSearch.periodSingle({ date: dateLabelOf('2026-06-24T10:00:00Z') }),
            );
        });

        it('offers no remaining label when every passage fits', () => {
            const encounters = encounterMapOf([encounterOf('enc-1', '2026-06-24T10:00:00Z')]);
            const hits = [hitOf({ chunkId: 'chunk-1', encounterId: 'enc-1' })];

            const view = passageDisplay.getPassagesView('sleep', new TranscriptSearchResult(hits, 1, 1), encounters);

            expect(view.remainingLabel).toBeNull();
            expect(view.summary).toBe(
                LL.subjectSearch.passageSummary({
                    passages: LL.subjectSearch.nbPassagesOne(),
                    encounters: LL.subjectSearch.nbEncountersOne(),
                }),
            );
        });

        it('leaves the period label null when no hit maps to a loaded encounter', () => {
            const view = passageDisplay.getPassagesView(
                'sleep',
                new TranscriptSearchResult([hitOf({ chunkId: 'chunk-1', encounterId: 'enc-unknown' })], 1, 1),
                new Map(),
            );

            expect(view.periodLabel).toBeNull();
        });
    });

    describe('getEvolutionView', () => {
        const encounters = encounterMapOf([
            encounterOf('enc-1', '2026-06-24T10:00:00Z'),
            encounterOf('enc-2', '2026-07-08T10:00:00Z'),
            encounterOf('enc-3', '2026-07-22T10:00:00Z'),
            encounterOf('enc-4', '2026-08-26T10:00:00Z'),
            encounterOf('enc-5', '2026-11-04T10:00:00Z'),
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

            const view = evolutionDisplay.getEvolutionView('their sister', result, encounters);

            expect(view.kind).toBe(SubjectSearchViewKind.Evolution);
            expect(view.title).toBe(LL.subjectSearch.evolutionTitleMany({ query: 'their sister', present: 2, total: 5 }));
            expect(view.sectionLabel).toBe(LL.subjectSearch.evolutionSection());
            expect(view.privacyNote).toBe(LL.subjectSearch.evolutionPrivacyNote());
        });

        it('uses the singular title for one present encounter', () => {
            const result = new EvolutionSearchResult([presenceOf('enc-1', true)], 1, 12);

            const view = evolutionDisplay.getEvolutionView('their sister', result, encounters);

            expect(view.title).toBe(LL.subjectSearch.evolutionTitleOne({ query: 'their sister', total: 12 }));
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

            const view = evolutionDisplay.getEvolutionView('their sister', result, encounters);

            expect(view.firstLastLabel).toBe(
                LL.subjectSearch.firstLastMention({
                    first: dateLabelOf('2026-06-24T10:00:00Z'),
                    last: dateLabelOf('2026-11-04T10:00:00Z'),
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

            const view = evolutionDisplay.getEvolutionView('their sister', result, encounters);

            expect(view.firstLastLabel).toBe(
                LL.subjectSearch.singleMention({ date: dateLabelOf('2026-06-24T10:00:00Z') }),
            );
        });

        it('leaves the first and last mention null without any present encounter', () => {
            const result = new EvolutionSearchResult([presenceOf('enc-1', false)], 1, 1);

            const view = evolutionDisplay.getEvolutionView('their sister', result, encounters);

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

            const view = evolutionDisplay.getEvolutionView('their sister', result, encounters);

            expect(view.entries).toHaveLength(3);
            expect(view.entries[0].id).toBe('absent-enc-1-enc-2');
            expect(view.entries[0].kind).toBe(SubjectEvolutionEntryKind.AbsentGroup);
            expect(view.entries[0].encounterId).toBeNull();
            expect(view.entries[0].dateLabel).toBe(
                LL.subjectSearch.absentRange({
                    first: dateLabelOf('2026-06-24T10:00:00Z'),
                    last: dateLabelOf('2026-07-08T10:00:00Z'),
                }),
            );
            expect(view.entries[0].absentLabel).toBe(LL.subjectSearch.absentCount({ count: 2 }));
            expect(view.entries[1].id).toBe('enc-3');
            expect(view.entries[1].kind).toBe(SubjectEvolutionEntryKind.Present);
            expect(view.entries[1].encounterId).toBe('enc-3');
            expect(view.entries[1].passage?.chunkId).toBe('chunk-best');
            expect(view.entries[1].passageCountLabel).toBe(LL.subjectSearch.seePassages({ count: 2 }));
            expect(view.entries[2].id).toBe('enc-4');
            expect(view.entries[2].kind).toBe(SubjectEvolutionEntryKind.AbsentSingle);
            expect(view.entries[2].encounterId).toBe('enc-4');
            expect(view.entries[2].dateLabel).toBe(dateLabelOf('2026-08-26T10:00:00Z'));
            expect(view.entries[2].absentLabel).toBe(LL.subjectSearch.absentTheme());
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

            const view = evolutionDisplay.getEvolutionView('their sister', result, encounters);

            expect(view.entries[0].kind).toBe(SubjectEvolutionEntryKind.AbsentSingle);
            expect(view.entries[0].absentLabel).toBe(LL.subjectSearch.absentTheme());
            expect(view.entries[1].passageCountLabel).toBeNull();
        });

        it('leaves the passage empty when a present encounter carries no best hit', () => {
            const result = new EvolutionSearchResult([presenceOf('enc-1', true)], 1, 1);

            const view = evolutionDisplay.getEvolutionView('their sister', result, encounters);

            expect(view.entries[0].kind).toBe(SubjectEvolutionEntryKind.Present);
            expect(view.entries[0].passage).toBeNull();
        });

        it('keeps an empty date label when an absence maps to no loaded encounter', () => {
            const result = new EvolutionSearchResult([presenceOf('enc-missing', false)], 1, 1);

            const view = evolutionDisplay.getEvolutionView('their sister', result, new Map());

            expect(view.entries[0].dateLabel).toBe('');
        });
    });

    describe('secondary notices', () => {
        it('describes the empty state for several encounters', () => {
            const view = noticeDisplay.getEmptyView(12);

            expect(view.kind).toBe(SubjectSearchViewKind.Notice);
            expect(view.noticeKind).toBe(SubjectNoticeKind.Empty);
            expect(view.title).toBe(LL.subjectSearch.emptyTitle());
            expect(view.body).toBe(LL.subjectSearch.emptyBody({ count: 12 }));
            expect(view.privacyNote).toBe(LL.subjectSearch.passagePrivacyNote());
        });

        it('uses the singular empty sentence for one encounter', () => {
            const view = noticeDisplay.getEmptyView(1);

            expect(view.body).toBe(LL.subjectSearch.emptyBodyOne());
        });

        it('describes the preparing state', () => {
            const view = noticeDisplay.getPreparingView();

            expect(view.noticeKind).toBe(SubjectNoticeKind.Preparing);
            expect(view.title).toBe(LL.subjectSearch.preparingTitle());
            expect(view.body).toBe(LL.subjectSearch.preparingBody());
            expect(view.actionLabel).toBeNull();
        });

        it('describes the single encounter state', () => {
            const view = noticeDisplay.getSingleEncounterView();

            expect(view.noticeKind).toBe(SubjectNoticeKind.SingleEncounter);
            expect(view.title).toBe(LL.subjectSearch.singleTitle());
            expect(view.body).toBe(LL.subjectSearch.singleBody());
        });

        it('offers a retry action on failure', () => {
            const view = noticeDisplay.getFailureView();

            expect(view.noticeKind).toBe(SubjectNoticeKind.Failure);
            expect(view.title).toBe(LL.subjectSearch.failureTitle());
            expect(view.body).toBe(LL.subjectSearch.failureBody());
            expect(view.actionLabel).toBe(LL.shell.retry());
        });

        it('offers a retry action when the embedding model is unavailable', () => {
            const view = noticeDisplay.getModelUnavailableView();

            expect(view.noticeKind).toBe(SubjectNoticeKind.ModelUnavailable);
            expect(view.title).toBe(LL.subjectSearch.modelUnavailableTitle());
            expect(view.body).toBe(LL.subjectSearch.modelUnavailableBody());
            expect(view.actionLabel).toBe(LL.shell.retry());
        });
    });
});
