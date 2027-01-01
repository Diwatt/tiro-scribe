import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, EncounterSummary } from '@/Entity';
import type { EncounterRepository } from '@/Repository';
import { SummarySourceLoader } from '@/ViewModel/PatientSearch/Synthesis/SummarySourceLoader';

dayjs.extend(utc);

const encounterOf = (uuid: string, iso: string): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, createdAt: dayjs.utc(iso) });

const summaryOf = (encounterId: string, text: string, isComplete = true): EncounterSummary =>
    new EncounterSummary({ encounterId, text, isComplete });

const loaderOf = (summaries: Record<string, EncounterSummary>): SummarySourceLoader =>
    new SummarySourceLoader({
        findEncounterSummary: async (encounterId: string) => summaries[encounterId] ?? null,
    } as unknown as EncounterRepository);

describe('SummarySourceLoader', () => {
    it('loads the encounters holding a readable summary, newest first', async () => {
        const encounters = [
            encounterOf('enc-old', '2026-01-10T10:00:00Z'),
            encounterOf('enc-new', '2026-03-10T10:00:00Z'),
            encounterOf('enc-mid', '2026-02-10T10:00:00Z'),
        ];
        const loader = loaderOf({
            'enc-old': summaryOf('enc-old', 'Résumé ancien'),
            'enc-new': summaryOf('enc-new', 'Résumé récent'),
            'enc-mid': summaryOf('enc-mid', 'Résumé du milieu'),
        });

        const sources = await loader.load(encounters, 5);

        expect(sources.map((source) => [source.encounterId, source.text])).toEqual([
            ['enc-new', 'Résumé récent'],
            ['enc-mid', 'Résumé du milieu'],
            ['enc-old', 'Résumé ancien'],
        ]);
    });

    it('skips an encounter without a summary, an incomplete one and an empty one', async () => {
        const encounters = [
            encounterOf('enc-missing', '2026-03-10T10:00:00Z'),
            encounterOf('enc-partial', '2026-02-10T10:00:00Z'),
            encounterOf('enc-blank', '2026-01-10T10:00:00Z'),
            encounterOf('enc-kept', '2025-12-10T10:00:00Z'),
        ];
        const loader = loaderOf({
            'enc-partial': summaryOf('enc-partial', 'Résumé partiel', false),
            'enc-blank': summaryOf('enc-blank', '   '),
            'enc-kept': summaryOf('enc-kept', 'Résumé gardé'),
        });

        const sources = await loader.load(encounters, 5);

        expect(sources.map((source) => source.encounterId)).toEqual(['enc-kept']);
    });

    it('stops at the limit', async () => {
        const encounters = [
            encounterOf('enc-1', '2026-01-10T10:00:00Z'),
            encounterOf('enc-2', '2026-02-10T10:00:00Z'),
            encounterOf('enc-3', '2026-03-10T10:00:00Z'),
        ];
        const loader = loaderOf({
            'enc-1': summaryOf('enc-1', 'Résumé 1'),
            'enc-2': summaryOf('enc-2', 'Résumé 2'),
            'enc-3': summaryOf('enc-3', 'Résumé 3'),
        });

        const sources = await loader.load(encounters, 2);

        expect(sources.map((source) => source.encounterId)).toEqual(['enc-3', 'enc-2']);
    });

    it('answers no source without any summary', async () => {
        const loader = loaderOf({});

        expect(await loader.load([encounterOf('enc-1', '2026-01-10T10:00:00Z')], 5)).toEqual([]);
    });
});
