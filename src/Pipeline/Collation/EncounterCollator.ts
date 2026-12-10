import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TrackStatementReader } from './TrackStatementReader';
import { TranscriptCollator } from './TranscriptCollator';
import { CollationRequest } from './Value/CollationRequest';
import type { CollatedTranscript } from './Value/CollatedTranscript';

/**
 * EncounterCollator - one encounter's collation read from what the pipeline
 * already persisted: the attributed reference turns and the native track
 * statements. The pass is pure and local, so it needs neither a step nor a
 * table; the delta the arbitration prompt appends stays one
 * CollationDeltaFormatter call away.
 */
export class EncounterCollator {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly trackStatementReader: TrackStatementReader,
        private readonly transcriptCollator: TranscriptCollator,
    ) {}

    /** The collated transcript of the encounter, or null while the asr pass has
     * not produced its reference turns. */
    public async collate(encounter: Encounter): Promise<CollatedTranscript | null> {
        const transcription = await this.encounterRepository.findTranscription(encounter);
        if (transcription === null) {
            return null;
        }
        const tracks = await this.trackStatementReader.readTracks(encounter.getUuid());

        return this.transcriptCollator.collate(
            new CollationRequest(
                transcription.getSpeechTurns(),
                transcription.getModelName(),
                tracks,
                encounter.getLanguageTag(),
            ),
        );
    }
}

Container.register(
    EncounterCollator,
    () =>
        new EncounterCollator(
            Container.get(EncounterRepository),
            Container.get(TrackStatementReader),
            Container.get(TranscriptCollator),
        ),
);
