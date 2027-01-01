import type { TranscriptSearch } from '@/Retrieval';
import type { SearchPreparation } from '../SearchPreparation';
import type { SearchQueue } from '../SearchQueue';

/** What runs a subject search: the terms search, the index preparation behind
 * the field and the queue that keeps one search at a time. */
export class SearchCollection {
    public constructor(
        public readonly transcriptSearch: TranscriptSearch,
        public readonly preparation: SearchPreparation,
        public readonly queue: SearchQueue,
    ) {}
}
