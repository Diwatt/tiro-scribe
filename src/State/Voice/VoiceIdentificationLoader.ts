import { Container } from '@/Core/Container';
import type { Encounter, Patient } from '@/Entity';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterScreenFormatter, EncounterSummaryFormatter, PatientFormatter } from '@/ViewData';
import { VoiceIdentificationClosest } from './Value/VoiceIdentificationClosest';
import { VoiceIdentificationSnapshot } from './Value/VoiceIdentificationSnapshot';

/**
 * VoiceIdentificationLoader - reads what the voice identification screen
 * shows for one encounter: the session recap, its subject and the optional
 * closest confirmed subject. A missing encounter, a subjectless encounter or
 * an already named confirmed subject resolves to a settled snapshot.
 */
export class VoiceIdentificationLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly screenFormatter: EncounterScreenFormatter,
        private readonly patientFormatter: PatientFormatter,
    ) {}

    public async load(encounterUuid: string): Promise<VoiceIdentificationSnapshot> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
        const patientId = encounter?.getPatientId() ?? null;
        const patient = patientId === null ? null : await this.patientRepository.findOne({ uuid: patientId });
        if (encounter === null || patientId === null || patient === null) {
            return VoiceIdentificationSnapshot.createSettled();
        }
        if (patient.getIsConfirmed() && patient.getMemorableLabel() !== null) {
            return VoiceIdentificationSnapshot.createSettled();
        }
        const patients = await this.patientRepository.findAllInCreationOrder();
        const ranks = PatientRepository.getCreationRanks(patients);
        const closest = this.getClosest(
            encounter,
            patientId,
            new Map(patients.map((candidate) => [candidate.getUuid(), candidate])),
            ranks,
        );
        const paragraphs = await this.getSummaryParagraphs(encounter);

        return new VoiceIdentificationSnapshot(
            this.screenFormatter.getTitle(encounter.getCreatedAt()),
            this.screenFormatter.getDuration(encounter.getTotalDuration()),
            paragraphs,
            patientId,
            closest?.patientId ?? null,
            closest?.patientName ?? null,
            this.patientFormatter.getPseudonym(ranks.get(patientId) ?? 1),
            !patient.getIsConfirmed(),
        );
    }

    private getClosest(
        encounter: Encounter,
        provisionalPatientId: string,
        patientsById: ReadonlyMap<string, Patient>,
        ranks: ReadonlyMap<string, number>,
    ): VoiceIdentificationClosest | null {
        const suggestedPatientId = encounter.getSuggestedPatientId();
        if (suggestedPatientId === null || suggestedPatientId === provisionalPatientId) {
            return null;
        }
        const suggested = patientsById.get(suggestedPatientId);
        const rank = ranks.get(suggestedPatientId);
        if (suggested === undefined || rank === undefined || !suggested.getIsConfirmed()) {
            return null;
        }

        return new VoiceIdentificationClosest(
            suggestedPatientId,
            this.patientFormatter.getDisplayName(rank, suggested.getMemorableLabel()),
        );
    }

    /** The complete summary's paragraphs, else a single transcript excerpt. */
    private async getSummaryParagraphs(encounter: Encounter): Promise<readonly string[]> {
        const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());
        if (summary?.isSummarized()) {
            const paragraphs = EncounterSummaryFormatter.fromSummary(summary).paragraphs;
            if (paragraphs.length > 0) {
                return paragraphs;
            }
        }
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const excerpt = transcription?.getSpeechTurns()[0]?.text ?? '';

        return excerpt === '' ? [] : [excerpt];
    }
}

Container.register(
    VoiceIdentificationLoader,
    () =>
        new VoiceIdentificationLoader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(EncounterScreenFormatter),
            Container.get(PatientFormatter),
        ),
);
