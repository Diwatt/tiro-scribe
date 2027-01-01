import type { IngestJournal, PackLocation, PackReader, RunEraser } from '@/Scenario';

/** The pack's on-disk state: where it is pushed, the reader that opens it, the
 * journal of the ingested sessions and the eraser of the previous run. */
export class PackStorage {
    public constructor(
        public readonly reader: PackReader,
        public readonly location: PackLocation,
        public readonly journal: IngestJournal,
        public readonly runEraser: RunEraser,
    ) {}
}
