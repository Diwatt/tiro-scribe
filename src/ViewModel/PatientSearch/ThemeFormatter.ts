import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import { SampleContent } from '../Preview/SampleContent';
import { ThemeSectionView } from './Value/ThemeSectionView';
import { ThemeView } from './Value/ThemeView';

/*
 * ==========================================================================
 * TODO(data) - THE RECURRING THEMES ARE SAMPLES (DESIGN.md 2.8, frame G7)
 * --------------------------------------------------------------------------
 * Missing: the themes of a subject and their weight in each encounter,
 * computed once the index is ready, and the medical-device opinion.
 * What is real here: the number of encounters and the months they span.
 * What is invented: the names (the three suggestions) and every bar.
 * To plug: hand the themes to getSection() from the search loader, then drop
 * SampleContent and the sample tag of PatientThemeList.
 * ==========================================================================
 */

/** ThemeFormatter - the themes that come back over a subject's encounters; none under two encounters. */
export class ThemeFormatter {
    private static readonly SAMPLE_BARS: readonly (readonly number[])[] = [
        [1, 1, 0.8, 0.6, 0.8, 0.5, 0.4, 0.4, 0.3, 0.3, 0.2, 0.2],
        [0.2, 0, 0.2, 0.2, 0.4, 0.4, 0.6, 0.6, 0.8, 0.8, 1, 1],
        [0, 0, 0.5, 0, 0, 0.4, 0, 0.6, 0, 0, 0.7, 0.9],
    ];

    public constructor(
        private readonly localization: Localization,
        private readonly sampleContent: SampleContent,
    ) {}

    public getSection(encounters: readonly Encounter[]): ThemeSectionView | null {
        if (!this.sampleContent.isShown() || encounters.length < 2) {
            return null;
        }
        const Ll = this.localization.getLL();
        const dates = encounters
            .map((encounter) => encounter.getCreatedAt())
            .sort((first, second) => first.valueOf() - second.valueOf());
        const first = dates[0]?.local().format('MMMM') ?? '';
        const last = dates[dates.length - 1]?.local().format('MMMM') ?? '';
        const names = [
            Ll.subjectSearch.suggestionSleep(),
            Ll.subjectSearch.suggestionWork(),
            Ll.subjectSearch.suggestionFamily(),
        ];

        return new ThemeSectionView(
            first === last ? first : Ll.synthesis.themePeriod({ first, last }),
            names.map((name, index) => this.getTheme(name, index, encounters.length)),
        );
    }

    private getTheme(name: string, index: number, total: number): ThemeView {
        const synthesis = this.localization.getLL().synthesis;
        const pattern = ThemeFormatter.SAMPLE_BARS[index] ?? [];
        const bars = Array.from({ length: total }, (_, position) => pattern[position % pattern.length] ?? 0);
        const count = bars.filter((bar) => bar > 0).length;

        return new ThemeView(
            name,
            synthesis.themeCount({ count, total }),
            synthesis.themeLabel({ name, count, total }),
            bars,
        );
    }
}

Container.register(
    ThemeFormatter,
    () => new ThemeFormatter(Container.get(Localization), Container.get(SampleContent)),
);
