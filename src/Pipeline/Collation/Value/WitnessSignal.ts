import type { WitnessCause } from './WitnessCause';

/**
 * WitnessSignal - one doubt the surgical witness raises over a reference
 * transcript: its cause, the audio span it covers, and the measured divergence
 * or confidence when the engine published one. The reference text itself is
 * never touched.
 */
export class WitnessSignal {
    public constructor(
        public readonly cause: WitnessCause,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly turnId: string | null,
        public readonly sourceId: string,
        public readonly divergence: number | null,
        public readonly confidence: number | null,
    ) {}
}
