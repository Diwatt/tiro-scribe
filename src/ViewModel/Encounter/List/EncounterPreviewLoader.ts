import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { EncounterReadinessReader } from '@/Service/EncounterReadinessReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { EncounterPreviewSource } from '@/ViewModel/Encounter/List/Value/EncounterPreviewSource';
import { ReadableEncounter } from '../Sheet/Value/ReadableEncounter';

/** EncounterPreviewLoader - reads the readable encounters into the home's preview
 * sources; the ones whose analysis still runs carry the "analysis in progress" flag. */
export class EncounterPreviewLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly readinessReader: EncounterReadinessReader,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    public async loadAll(): Promise<EncounterPreviewSource[]> {
        const encounters = await this.encounterRepository.findAllNewestFirst();

        return this.buildSources(await this.keepReadable(encounters));
    }

    public async loadRecent(limit: number): Promise<EncounterPreviewSource[]> {
        const encounters = await this.encounterRepository.findAllNewestFirst();

        return this.buildSources((await this.keepReadable(encounters)).slice(0, limit));
    }

    private async buildSources(readable: readonly ReadableEncounter[]): Promise<EncounterPreviewSource[]> {
        const patients = await this.patientRepository.findAllInCreationOrder();
        const identities = this.identityReader.readAll(patients);
        const sources: EncounterPreviewSource[] = [];
        for (const entry of readable) {
            const encounter = entry.encounter;
            const transcription = await this.encounterRepository.findTranscription(encounter);
            const patientId = encounter.getPatientId();
            const subject = patientId === null ? null : (identities.get(patientId) ?? null);
            sources.push(
                new EncounterPreviewSource(
                    encounter.getUuid(),
                    encounter.getCreatedAt(),
                    transcription?.getOpeningWords() ?? '',
                    subject,
                    !entry.readiness.isAnalysisComplete,
                ),
            );
        }

        return sources;
    }

    private async keepReadable(encounters: readonly Encounter[]): Promise<ReadableEncounter[]> {
        const readinessById = await this.readinessReader.readAll(encounters);
        const kept: ReadableEncounter[] = [];
        for (const encounter of encounters) {
            const readiness = readinessById.get(encounter.getUuid());
            if (readiness?.isReadable) {
                kept.push(new ReadableEncounter(encounter, readiness));
            }
        }

        return kept;
    }
}

Container.register(
    EncounterPreviewLoader,
    () =>
        new EncounterPreviewLoader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(EncounterReadinessReader),
            Container.get(PatientIdentityReader),
        ),
);
