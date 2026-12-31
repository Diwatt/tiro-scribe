import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { DateFormatter } from './DateFormatter';
import { AskView } from './Value/AskView';

/**
 * AskFormatter - the question screen (G4) wording of docs/DESIGN.md
 * § 2.8: heading, subtitle counted from the subject's encounters, the free
 * question field and the two tappable examples.
 */
export class AskFormatter {
    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: DateFormatter,
    ) {}

    public getAskView(encounters: readonly Encounter[]): AskView {
        const Ll = this.localization.getLL();

        return new AskView(
            Ll.subjectSearch.title(),
            this.getSubtitle(encounters, Ll),
            Ll.subjectSearch.placeholder(),
            [Ll.subjectSearch.exampleSleep(), Ll.subjectSearch.exampleLastTime()],
            Ll.subjectSearch.examples(),
            Ll.subjectSearch.searchAction(),
            Ll.subjectSearch.privacyNote(),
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
            return Ll.subjectSearch.subtitleEmpty();
        }
        const date = this.dateFormatter.getDateLabel(earliest.getCreatedAt());
        if (encounters.length === 1) {
            return Ll.subjectSearch.subtitleOne({ date });
        }

        return Ll.subjectSearch.subtitleMany({ count: encounters.length, date });
    }
}

Container.register(
    AskFormatter,
    () => new AskFormatter(Container.get(Localization), Container.get(DateFormatter)),
);
