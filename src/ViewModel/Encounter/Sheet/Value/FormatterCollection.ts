import type { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import type { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import type { ProgressLineFormatter } from '../ProgressLineFormatter';
import type { SummaryFormatter } from '../SummaryFormatter';
import type { TranscriptFormatter } from '../TranscriptFormatter';

/** The wording the encounter sheet composes: heading, transcript, progress line,
 * summary and subject name. */
export class FormatterCollection {
    public constructor(
        public readonly heading: EncounterHeadingFormatter,
        public readonly transcript: TranscriptFormatter,
        public readonly progress: ProgressLineFormatter,
        public readonly summary: SummaryFormatter,
        public readonly patient: PatientFormatter,
    ) {}
}
