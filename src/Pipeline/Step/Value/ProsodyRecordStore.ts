import type { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import type { TurnProsodyRecordRepository } from '@/Repository/TurnProsodyRecordRepository';

/**
 * ProsodyRecordStore - the encounter's persisted rows the prosody step works
 * with: the encounter and its transcription, the per-turn prosody records, the
 * acoustic quality row and the persisted vad track.
 */
export class ProsodyRecordStore {
    public constructor(
        public readonly encounterRepository: EncounterRepository,
        public readonly turnProsodyRepository: TurnProsodyRecordRepository,
        public readonly acousticQualityRepository: EncounterAcousticQualityRepository,
        public readonly vadTrackRepository: EncounterVadTrackRepository,
    ) {}
}
