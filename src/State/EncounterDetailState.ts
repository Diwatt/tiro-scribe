import { observable } from '@legendapp/state';
import type { Dayjs } from 'dayjs';
import { Speaker } from '@/Components/Kit';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, SpeechTurn } from '@/Entity';
import { EncounterNotFound } from '@/Exception';
import { PipelineLifecycle, QueueStatus, type QueueStatusKind } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterVoice, HabitStatus, TranscriptLine, VoiceTrack } from '@/Screen/Display';
import { EncounterDetailSnapshot } from './EncounterDetailSnapshot';

/**
 * EncounterDetailState – ViewModel for the encounter fiche: loads the Encounter
 * and its Transcription from the local database and maps raw speech turns into
 * the screen model (transcript lines + neutral voice tab until prosody lands).
 */
export class EncounterDetailState {
    public static readonly DEFAULT_PATIENT_NAME = 'Subject';
    public static readonly MS_PER_MINUTE = 60_000;
    public static readonly MS_PER_SECOND = 1_000;
    public static readonly RANK = 1;
    public static readonly SECONDS_PER_MINUTE = 60;

    private static readonly THERAPIST_LABEL = 'therapist';

    // Starts as loading: the fiche has no content until the first load resolves.
    public readonly snapshot$ = observable(EncounterDetailState.createEmptySnapshot());

    private stopRefreshing: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly pipelineLifecycle: PipelineLifecycle,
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

            this.snapshot$.set(EncounterDetailState.buildSnapshot(encounter, speechTurns, queueStatus));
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

    private static buildSnapshot(
        encounter: Encounter,
        speechTurns: readonly SpeechTurn[],
        queueStatus: QueueStatusKind,
    ): EncounterDetailSnapshot {
        const durationMinutes = Math.round(encounter.getTotalDuration() / EncounterDetailState.MS_PER_MINUTE);

        return EncounterDetailSnapshot.create(
            EncounterDetailState.DEFAULT_PATIENT_NAME,
            EncounterDetailState.RANK,
            EncounterDetailState.formatTitle(encounter.getCreatedAt()),
            `${durationMinutes} min`,
            EncounterDetailState.toLines(speechTurns),
            EncounterDetailState.createNeutralVoice(durationMinutes),
            true,
            null,
            queueStatus,
        );
    }

    private static createEmptySnapshot(): EncounterDetailSnapshot {
        return EncounterDetailSnapshot.create(
            EncounterDetailState.DEFAULT_PATIENT_NAME,
            0,
            '',
            '',
            [],
            EncounterDetailState.createNeutralVoice(0),
            true,
        );
    }

    private static createEmptyTrack(): VoiceTrack {
        return VoiceTrack.create([], 0, 0);
    }

    private static formatTitle(createdAt: Dayjs): string {
        return createdAt.format('dddd D MMM · HH:mm');
    }

    private static formatTurnTime(startTimeMs: number): string {
        const totalSeconds = Math.floor(startTimeMs / EncounterDetailState.MS_PER_SECOND);
        const minutes = Math.floor(totalSeconds / EncounterDetailState.SECONDS_PER_MINUTE);
        const seconds = totalSeconds % EncounterDetailState.SECONDS_PER_MINUTE;

        return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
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
        ),
);
