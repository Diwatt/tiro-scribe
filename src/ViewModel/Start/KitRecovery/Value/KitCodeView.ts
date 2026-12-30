import type { KitCodeResult } from './KitCodeResult';

/** What the kit-code screen renders: the typed code, its display groups, its
 * validity and the verification outcome. */
export class KitCodeView {
    public constructor(
        public readonly code: string,
        public readonly codeGroups: readonly string[],
        public readonly isCodeValid: boolean,
        public readonly result: KitCodeResult,
    ) {}
}
