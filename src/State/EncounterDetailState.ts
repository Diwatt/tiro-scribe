import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Speaker } from '@/Components/Kit';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, SpeechTurn } from '@/Entity';
import { EncounterNotFound } from '@/Exception';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { PipelineLifecycle, QueueStatus, type QueueStatusKind } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterVoice, HabitStatus, TranscriptLine, VoiceTrack } from '@/Screen/Display';
import { EncounterDetailSnapshot } from './EncounterDetailSnapshot';

dayjs.extend(duration);

/**
 * EncounterDetailState – ViewModel for the encounter fiche: loads the Encounter
 * and its Transcription from the local database and maps raw speech turns into
 * the screen model (transcript lines + neutral voice tab until prosody lands).
 */
export class EncounterDetailState {
    private static readonly THERAPIST_LABEL = 'therapist';

    // Starts as loading: the fiche has no content until the first load resolves.
    public readonly snapshot$ = observable(EncounterDetailState.createEmptySnapshot());

    private stopRefreshing: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly localization: Localization,
    ) {}

    public get isLoading(): boolean {
        return this.snapshot$.isLoading.get();
    }

    public async load(uuid: string): Promise<void> {
        await this.refresh(uuid, true);
        this.listenForDrainFinished(uuid);
    }

    /** The fiche closes: the state stops listening to the pipeline (the
     * screen calls it when it unmounts). */
    public dispose(): void {
        this.stopRefreshing?.();
        this.stopRefreshing = null;
    }

    /** While the fiche is open, a finished drain rereads the queue (and the
     * transcript it wrote) silently: no loading flash, the fiche follows the
     * processing without being reopened. */
    private listenForDrainFinished(uuid: string): void {
        this.stopRefreshing?.();
        this.stopRefreshing = this.pipelineLifecycle.onDrainFinished(() => {
            void this.refresh(uuid, false);
        });
    }

    private async refresh(uuid: string, isLoading: boolean): Promise<void> {
        this.snapshot$.isLoading.set(isLoading);
        this.snapshot$.error.set(null);

        try {
            const encounter = await this.encounterRepository.findOne({ uuid });
            if (encounter === null) {
                throw new EncounterNotFound(uuid);
            }
            const transcription = await this.encounterRepository.findTranscriptionOf(encounter);
            const speechTurns = transcription?.getSpeechTurns() ?? [];
            // The queue decides the state, never the presence of a transcript
            // row: the asr step writes it window by window.
            const queueItems = await this.queueItemRepository.findByEncounter(uuid);
            const queueStatus = QueueStatus.derive(queueItems).kind;

            this.snapshot$.set(
                EncounterDetailState.buildSnapshot(this.translationFunctions(), encounter, speechTurns, queueStatus),
            );
            this.logger.debug('[EncounterDetailState] loaded', {
                uuid,
                nbSpeechTurns: speechTurns.length,
                queueStatus,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.snapshot$.error.set(message);
            this.logger.error('[EncounterDetailState] load failed', { uuid, message });
        } finally {
            this.snapshot$.isLoading.set(false);
        }
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }

    private static buildSnapshot(
        ll: TranslationFunctions,
        encounter: Encounter,
        speechTurns: readonly SpeechTurn[],
        queueStatus: QueueStatusKind,
    ): EncounterDetailSnapshot {
        const totalDuration = dayjs.duration(encounter.getTotalDuration());
        const durationMinutes = EncounterDetailState.minutesOf(totalDuration);

        return EncounterDetailSnapshot.create(
            ll.encounterDetail.defaultPatientName(),
            encounter.getCreatedAt().format(ll.encounterDetail.titleFormat()),
            ll.encounterDetail.durationMinutes({ nb: durationMinutes }),
            EncounterDetailState.toLines(speechTurns),
            EncounterDetailState.createNeutralVoice(durationMinutes),
            true,
            null,
            queueStatus,
        );
    }

    private static createEmptySnapshot(): EncounterDetailSnapshot {
        return EncounterDetailSnapshot.create('', '', '', [], EncounterDetailState.createNeutralVoice(0), true);
    }

    private static createEmptyTrack(): VoiceTrack {
        return VoiceTrack.create([], 0, 0);
    }

    private static createNeutralVoice(durationMinutes: number): EncounterVoice {
        return EncounterVoice.create(
            HabitStatus.create(0, 0, false),
            [],
            null,
            [],
            EncounterDetailState.createEmptyTrack(),
            EncounterDetailState.createEmptyTrack(),
            EncounterDetailState.createEmptyTrack(),
            durationMinutes,
        );
    }

    private static toLines(speechTurns: readonly SpeechTurn[]): readonly TranscriptLine[] {
        return speechTurns.map((speechTurn) =>
            TranscriptLine.create(
                EncounterDetailState.toSpeaker(speechTurn.speakerLabel),
                speechTurn.text,
                EncounterDetailState.formatTurnTime(speechTurn.startTime),
            ),
        );
    }

    /** The turn offset mm:ss, minutes allowed above 59: the plugin's format
     * reads modulo (61 min reads 01), so the total comes from the hours. */
    private static formatTurnTime(startTimeMs: number): string {
        const total = dayjs.duration(startTimeMs);
        const minutes = EncounterDetailState.minutesOf(total);

        return `${String(minutes).padStart(2, '0')}:${total.format('ss')}`;
    }

    /** The minutes a duration spans: the hours brought back to minutes. */
    private static minutesOf(total: Duration): number {
        return total.hours() * 60 + total.minutes();
    }

    private static toSpeaker(speakerLabel: string): Speaker {
        return speakerLabel === EncounterDetailState.THERAPIST_LABEL ? Speaker.Therapist : Speaker.Patient;
    }
}

Container.register(
    EncounterDetailState,
    () =>
        new EncounterDetailState(
            Container.get(AppLogger),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(PipelineLifecycle),
            Container.get(Localization),
        ),
);
