import type { ProsodyTrack } from './ProsodyTrack';

/** The three curves of one encounter, as the Voice tab draws them. */
export class EncounterProsodyTracks {
    public constructor(
        public readonly pitch: ProsodyTrack,
        public readonly articulation: ProsodyTrack,
        public readonly intensity: ProsodyTrack,
    ) {}
}
