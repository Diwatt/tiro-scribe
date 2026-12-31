import type { ThemeView } from './ThemeView';

/** The recurring themes of a subject and the months they span. */
export class ThemeSectionView {
    public constructor(
        public readonly periodLabel: string,
        public readonly themes: readonly ThemeView[],
    ) {}
}
