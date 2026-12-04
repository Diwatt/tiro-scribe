import { TiroScribeException } from './TiroScribeException';

export class EncounterNotFoundException extends TiroScribeException {
    public constructor(encounterUuid: string) {
        super(
            `Encounter not found: ${encounterUuid}`,
            'ENCOUNTER_NOT_FOUND',
            undefined,
            { encounterUuid },
        );
        this.name = 'EncounterNotFoundException';
    }
}
