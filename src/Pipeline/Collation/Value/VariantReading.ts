import type { WordVariant } from './WordVariant';

/**
 * VariantReading - one place where the tracks read the reference differently: the reference word
 * (null when only a track heard one) and the variant of every track that disagrees.
 */
export class VariantReading {
    public constructor(
        public readonly referenceText: string | null,
        public readonly variants: readonly WordVariant[],
    ) {}
}
