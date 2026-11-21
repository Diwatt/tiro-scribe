import type { Encounter } from '@/Entity';
import type { AssertionResult } from './AssertionResult';

/** One fixture recording played into a real session: the persisted encounter and its capture assertions. */
export class RecordedFixture {
    public constructor(
        public readonly encounter: Encounter,
        public readonly captureAssertions: readonly AssertionResult[],
    ) {}

    public prefixedAssertions(label: string): readonly AssertionResult[] {
        return this.captureAssertions.map((assertion) => assertion.withNamePrefix(label));
    }
}
