import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { LlmRunner } from '@/InferenceModel';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { PseudonymSuggester } from '../Naming/PseudonymSuggester';

/**
 * PseudonymProposalWriter - the subject-name proposals a completed summary
 * leaves on its encounter: asked from the reserved local LLM only while the
 * subject is still provisional, so a known or named patient never pays for one
 * more generation.
 */
export class PseudonymProposalWriter {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly suggester: PseudonymSuggester,
        private readonly logger: AppLogger,
    ) {}

    public async write(
        encounter: Encounter,
        summaryText: string,
        runner: LlmRunner,
        signal: AbortSignal,
    ): Promise<void> {
        if (signal.aborted || !(await this.isProvisional(encounter))) {
            return;
        }
        const proposals = await this.suggester.suggestOnRunner(runner, summaryText, encounter.getLanguageTag(), signal);
        if (signal.aborted || proposals.length === 0) {
            return;
        }
        await this.encounterRepository.persistSummaryPseudonymProposals(encounter.getUuid(), proposals);
    }

    /** A provisional subject still waits for its name; a confirmed or patientless
     * encounter has none to suggest. */
    private async isProvisional(encounter: Encounter): Promise<boolean> {
        const patientId = encounter.getPatientId();
        const patient = patientId === null ? null : await this.patientRepository.findOne({ uuid: patientId });
        if (patient === null) {
            this.logger.debug('[PseudonymProposalWriter] proposals skipped, no subject', {
                encounterUuid: encounter.getUuid(),
            });

            return false;
        }
        if (patient.getIsConfirmed()) {
            this.logger.debug('[PseudonymProposalWriter] proposals skipped, known subject', {
                encounterUuid: encounter.getUuid(),
            });

            return false;
        }

        return true;
    }
}

Container.register(
    PseudonymProposalWriter,
    () =>
        new PseudonymProposalWriter(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(PseudonymSuggester),
            Container.get(AppLogger),
        ),
);
