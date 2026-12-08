import type { TrackWord } from './TrackWord';

/**
 * DivergentWord - one word the sources spell differently: the reference word
 * (null when only a track heard one) and the variant of every track that
 * disagrees. The formatter bounds how many of them reach the arbitration
 * prompt.
 */
export class DivergentWord {
    public constructor(
        public readonly reference: TrackWord | null,
        public readonly variants: readonly TrackWord[],
    ) {}
}
