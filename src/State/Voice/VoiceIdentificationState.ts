import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Patient } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { Localization } from '@/Localization';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientStatus, type PatientSummary } from '@/ViewData';
import { PseudonymSuggester } from '@/Service';
import { PatientListState } from '@/State/Patient/PatientListState';
import { VoiceIdentificationLoader } from './VoiceIdentificationLoader';
import { VoiceIdentificationSnapshot } from './Value/VoiceIdentificationSnapshot';

/**
 * VoiceIdentificationState - one provisional voice or one unnamed first
 * subject: the association to a confirmed subject (the screen then replaces
 * itself with that subject's sheet) and the new-subject naming path whose
 * three symbolic pseudonyms come from the local LLM.
 */
export class VoiceIdentificationState {
    public readonly snapshot$: Observable<VoiceIdentificationSnapshot> = observable(VoiceIdentificationSnapshot.createLoading());
    public readonly isSelectorOpen: Observable<boolean> = observable(false);
    public readonly query: Observable<string> = observable('');
    public readonly isNameZoneOpen: Observable<boolean> = observable(false);
    public readonly proposals: Observable<readonly string[]> = observable<readonly string[]>([]);
    public readonly isGenerating: Observable<boolean> = observable(false);
    public readonly selectedProposal: Observable<string | null> = observable<string | null>(null);
    public readonly freeName: Observable<string> = observable('');
    public readonly isBusy: Observable<boolean> = observable(false);
    public readonly error: Observable<string | null> = observable<string | null>(null);

    private encounterUuid: string | null = null;
    private isProvisionalConfirmed = false;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly patientListState: PatientListState,
        private readonly suggester: PseudonymSuggester,
        private readonly loader: VoiceIdentificationLoader,
        private readonly localization: Localization,
    ) {}

    /** Resolves the encounter recap, its subject and the optional closest subject. */
    public async load(encounterUuid: string): Promise<void> {
        this.dispose();
        this.encounterUuid = encounterUuid;
        this.snapshot$.set(VoiceIdentificationSnapshot.createLoading());
        try {
            const snapshot = await this.loader.load(encounterUuid);
            this.snapshot$.set(snapshot);
            if (!snapshot.isSettled && !snapshot.isProvisional) {
                await this.suggestNames();
            }
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[VoiceIdentificationState] load failed', { encounterUuid, message });
            this.snapshot$.set(VoiceIdentificationSnapshot.createFailed(message));
        }
    }

    /** Associates the encounter with the closest subject, then replaces this screen with its sheet. */
    public async assignToClosest(): Promise<void> {
        const closestPatientId = this.snapshot$.get().closestPatientId;
        if (closestPatientId === null) {
            return;
        }
        await this.assignToPatient(closestPatientId);
    }

    /** Moves the encounter to a confirmed subject; the target's sheet replaces this screen. */
    public async assignToPatient(targetPatientId: string): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        this.error.set(null);
        this.isBusy.set(true);
        try {
            await this.encounterRepository.reassignPatientAndPruneProvisional(encounterUuid, targetPatientId);
            this.closeSelector();
            this.appRouter.replace(`/main/patient/${targetPatientId}`);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[VoiceIdentificationState] association failed', { encounterUuid, message });
            this.error.set(this.translationFunctions().voiceIdentification.associateFailed());
        } finally {
            this.isBusy.set(false);
        }
    }

    public closeSelector(): void {
        this.isSelectorOpen.set(false);
        this.query.set('');
    }

    public dispose(): void {
        this.encounterUuid = null;
        this.isProvisionalConfirmed = false;
        this.closeSelector();
        this.isNameZoneOpen.set(false);
        this.proposals.set([]);
        this.isGenerating.set(false);
        this.selectedProposal.set(null);
        this.freeName.set('');
        this.isBusy.set(false);
        this.error.set(null);
    }

    /** The chosen name, free text first: null while nothing usable is entered. */
    public getChosenNameOf(): string | null {
        const free = this.freeName.get().trim();
        if (free !== '') {
            return free.length <= Patient.MEMORABLE_LABEL_MAX_LENGTH ? free : null;
        }

        return this.selectedProposal.get();
    }

    /** The confirmed subjects the selector offers, filtered by the search query. */
    public getAssignablePatients(): PatientSummary[] {
        const currentId = this.snapshot$.get().patientUuid;
        const query = this.query.get().trim().toLocaleLowerCase();

        return this.patientListState.patients.get().filter(
            (patient) =>
                patient.id !== currentId &&
                patient.status !== PatientStatus.NewVoice &&
                (query.length === 0 || patient.name.toLocaleLowerCase().includes(query)),
        );
    }

    public goBack(): void {
        this.appRouter.back();
    }

    /** Opens the selector sheet over the confirmed subjects. */
    public async openSelector(): Promise<void> {
        if (!this.snapshot$.get().isProvisional) {
            return;
        }
        this.isSelectorOpen.set(true);
        await this.patientListState.load();
    }

    /** Reveals the new-subject path: confirms a provisional subject once, then asks the local LLM for pseudonyms. */
    public async openNameZone(): Promise<void> {
        if (this.isNameZoneOpen.get() || this.isBusy.get()) {
            return;
        }
        const snapshot = this.snapshot$.get();
        if (snapshot.isLoading || snapshot.isSettled) {
            return;
        }
        this.error.set(null);
        if (snapshot.isProvisional && !this.isProvisionalConfirmed) {
            const encounterUuid = this.encounterUuid;
            if (encounterUuid === null) {
                return;
            }
            this.isBusy.set(true);
            try {
                await this.encounterRepository.confirmProvisionalPatient(encounterUuid);
                this.isProvisionalConfirmed = true;
            } catch (error: unknown) {
                const message = ErrorMessage.describe(error);
                this.logger.error('[VoiceIdentificationState] confirmation failed', { encounterUuid, message });
                this.error.set(this.translationFunctions().voiceIdentification.confirmFailed());

                return;
            } finally {
                this.isBusy.set(false);
            }
        }
        this.isNameZoneOpen.set(true);
        await this.suggestNames();
    }

    /** Keeps the numbered pseudonym: the subject was already confirmed, nothing is written. */
    public keepPseudonym(): void {
        this.appRouter.back();
    }

    public selectProposal(name: string): void {
        this.selectedProposal.set(name);
        this.freeName.set('');
    }

    public setFreeName(value: string): void {
        this.freeName.set(value);
        this.selectedProposal.set(null);
    }

    public setQuery(query: string): void {
        this.query.set(query);
    }

    /** Asks for three new symbolic pseudonyms; without a summary, nothing is requested. */
    public async suggestNames(): Promise<void> {
        this.selectedProposal.set(null);
        const summaryText = this.snapshot$.get().summaryParagraphs.join('\n\n');
        if (summaryText.trim() === '') {
            this.proposals.set([]);

            return;
        }
        this.isGenerating.set(true);
        try {
            this.proposals.set([...(await this.suggester.suggest(summaryText))]);
        } catch (error: unknown) {
            this.logger.warn('[VoiceIdentificationState] name suggestion failed', {
                message: ErrorMessage.describe(error),
            });
            this.proposals.set([]);
        } finally {
            this.isGenerating.set(false);
        }
    }

    /** Persists the chosen name — nothing is written before this explicit action. */
    public async useName(): Promise<void> {
        const chosen = this.getChosenNameOf();
        const patientUuid = this.snapshot$.get().patientUuid;
        if (chosen === null || patientUuid === null || this.isBusy.get()) {
            return;
        }
        this.error.set(null);
        this.isBusy.set(true);
        try {
            await this.patientRepository.setMemorableLabel(patientUuid, chosen);
            this.appRouter.back();
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[VoiceIdentificationState] save failed', { patientUuid, message });
            this.error.set(this.translationFunctions().voiceIdentification.saveFailed());
        } finally {
            this.isBusy.set(false);
        }
    }

    private translationFunctions() {
        return this.localization.getLL();
    }
}

Container.register(
    VoiceIdentificationState,
    () =>
        new VoiceIdentificationState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(PatientListState),
            Container.get(PseudonymSuggester),
            Container.get(VoiceIdentificationLoader),
            Container.get(Localization),
        ),
);
