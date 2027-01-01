import type { RecentMark } from '@/Pipeline';

/** The last encounters' marks for one measure: the marks themselves, the
 * sentence dating them and the label counting those out of range. */
export class RecentMarkListView {
    public constructor(
        public readonly marks: readonly RecentMark[],
        public readonly since: string,
        public readonly label: string,
    ) {}
}
