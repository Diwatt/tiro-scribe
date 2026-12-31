import type { BasisKind } from './BasisKind';
import type { BasisSource } from './BasisSource';

/** The sources a synthesis starts from, told to the therapist before it is launched. */
export class Basis {
    public constructor(
        public readonly kind: BasisKind,
        public readonly query: string,
        public readonly sources: readonly BasisSource[],
    ) {}
}
