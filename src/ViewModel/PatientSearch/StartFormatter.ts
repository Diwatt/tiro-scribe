import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { DateFormatter } from './DateFormatter';
import { ThemeFormatter } from './ThemeFormatter';
import { StartView } from './Value/StartView';

/**
 * StartFormatter - the subject search before any search (docs/DESIGN.md § 2.8):
 * heading, subtitle counted from the encounters and three neutral suggestions.
 */
export class StartFormatter {
    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: DateFormatter,
        private readonly themeFormatter: ThemeFormatter,
    ) {}

    public getStartView(encounters: readonly Encounter[]): StartView {
        const Ll = this.localization.getLL();

        return new StartView(
            Ll.patientSearch.title(),
            this.getSubtitle(encounters, Ll),
            Ll.patientSearch.suggestions(),
            [
                Ll.patientSearch.suggestionSleep(),
                Ll.patientSearch.suggestionWork(),
                Ll.patientSearch.suggestionFamily(),
            ],
            Ll.patientSearch.privacyNote(),
            this.themeFormatter.getSection(encounters),
        );
    }

    private getEarliestEncounter(encounters: readonly Encounter[]): Encounter | null {
        let earliest: Encounter | null = null;
        for (const encounter of encounters) {
            if (earliest === null || encounter.getCreatedAt().valueOf() < earliest.getCreatedAt().valueOf()) {
                earliest = encounter;
            }
        }

        return earliest;
    }

    private getSubtitle(encounters: readonly Encounter[], Ll: TranslationFunctions): string {
        const earliest = this.getEarliestEncounter(encounters);
        if (earliest === null) {
            return Ll.patientSearch.subtitleEmpty();
        }
        const isYearShown = this.dateFormatter.isYearShown(
            encounters.map((encounter) => encounter.getCreatedAt()),
        );
        const date = this.dateFormatter.getDateLabel(earliest.getCreatedAt(), isYearShown);
        if (encounters.length === 1) {
            return Ll.patientSearch.subtitleOne({ date });
        }

        return Ll.patientSearch.subtitleMany({ count: encounters.length, date });
    }
}

Container.register(
    StartFormatter,
    () => new StartFormatter(Container.get(Localization), Container.get(DateFormatter), Container.get(ThemeFormatter)),
);
