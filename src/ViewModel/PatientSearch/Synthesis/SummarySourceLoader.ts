import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { EncounterRepository } from '@/Repository';
import { SummarySource } from './Value/SummarySource';

/**
 * SummarySourceLoader - the encounters that hold a readable summary, newest
 * first: the sources the summary-based synthesis starts from.
 */
export class SummarySourceLoader {
    public constructor(private readonly encounterRepository: EncounterRepository) {}

    public async load(encounters: readonly Encounter[], limit: number): Promise<readonly SummarySource[]> {
        const newestFirst = [...encounters].sort(
            (first, second) => second.getCreatedAt().valueOf() - first.getCreatedAt().valueOf(),
        );
        const sources: SummarySource[] = [];
        for (const encounter of newestFirst) {
            if (sources.length === limit) {
                break;
            }
            const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());
            if (summary === null || !summary.isSummarized()) {
                continue;
            }
            const text = summary.getText().trim();
            if (text === '') {
                continue;
            }
            sources.push(new SummarySource(encounter.getUuid(), encounter.getCreatedAt(), text));
        }

        return sources;
    }
}

Container.register(SummarySourceLoader, () => new SummarySourceLoader(Container.get(EncounterRepository)));
