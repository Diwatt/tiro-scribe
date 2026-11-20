import { observable } from '@legendapp/state';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { SpeechTurn } from '@/Entity';
import { Therapist } from '@/Entity/Therapist';
import { NoActiveTherapistException } from '@/Exception';
import type { AttributedTimedText } from '@/Pipeline';
import {
    TimedText,
    EncounterDiarizer,
    EncounterDiarizerFactory,
    PipelinePhase,
    SpeakerTimeline,
    StreamTranscriberFactory,
} from '@/Pipeline';
import { EncounterRepository, TherapistRepository } from '@/Repository';
import { TherapistEnrollment } from '@/Service';
import { EncounterTranscribeSnapshot } from '../Data/EncounterTranscribeSnapshot';

/**
 * EncounterTranscribe – Dev-console runner for the pull pipeline: opens a
 * native reader on the encrypted encounter recording (.dat), frames VAD
 * windows and transcribes every speech segment into speechTurns via the
 * StreamTranscriber. The diarize step replays the stream a second time and
 * assigns the speechTurns their speaker (patient/therapist) against the
 * enrolled therapist biocode.
 */
export class EncounterTranscribe {
    private static readonly DEFAULT_DAT_FILE_NAME = 'speech_thomas_16k.dat';

    public readonly state$ = observable(EncounterTranscribeSnapshot.create());
    public readonly datPath$ = observable(EncounterTranscribe.createDefaultDatPath());
    public readonly encounterUuid$ = observable<string | null>(null);

    private lastAsrModelName = '';
    private lastAsrModelVersion = '';
    private lastTranscribedPath: string | null = null;

    public constructor(
        private readonly transcriberFactory: StreamTranscriberFactory,
        private readonly encounterDiarizerFactory: EncounterDiarizerFactory,
        private readonly therapistEnrollment: TherapistEnrollment,
        private readonly therapistRepository: TherapistRepository,
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
    ) {}

    public get isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public setDatPath(path: string): void {
        this.datPath$.set(path);
    }

    public async runFromForm(): Promise<void> {
        await this.run(this.datPath$.get());
    }

    public async run(encryptedPath: string): Promise<void> {
        this.state$.isLoading.set(true);
        this.state$.error.set(null);
        this.state$.timings.set(null);
        this.state$.diarized.set(false);

        try {
            const startedAt = Date.now();
            this.logger.debug('[EncounterTranscribe] pipeline starting', { encryptedPath });
            const transcriber = await this.transcriberFactory.create();
            this.logger.debug('[EncounterTranscribe] pipeline assembled', { elapsedMs: Date.now() - startedAt });
            const transcription = await transcriber.transcribe(encryptedPath, await this.getEncounterLanguage());
            this.lastTranscribedPath = encryptedPath;
            this.lastAsrModelName = transcription.asrModelName;
            this.lastAsrModelVersion = transcription.asrModelVersion;
            const elapsedMs = Date.now() - startedAt;

            this.state$.speechTurns.set(transcription.speechTurns);
            this.state$.timings.set(transcription.timings);
            this.state$.elapsedMs.set(elapsedMs);
            await this.persistTranscription(encryptedPath, transcription.speechTurns);
            this.logger.debug('[EncounterTranscribe] done', {
                nbSpeechTurns: transcription.speechTurns.length,
                elapsedMs,
                decryptMs: transcription.timings.getMs(PipelinePhase.Decrypt),
                vadMs: transcription.timings.getMs(PipelinePhase.Vad),
                asrMs: transcription.timings.getMs(PipelinePhase.Asr),
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[EncounterTranscribe] failed', {
                message,
                raw: JSON.stringify(error, Object.getOwnPropertyNames(error as object)),
                stack: error instanceof Error ? error.stack : undefined,
            });
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    /**
     * Second pass on the speechTurns of the last transcription: replay the
     * stream on the diarization pull path (short single-voice phrases) and
     * attribute each speechTurn — as a dated text unit — to the majority
     * speaker over its interval, against the enrolled therapist biocode.
     * Units keep their bounds; a unit straddling two speakers gets a diluted
     * speakerConfidence. No-op without an enrolled therapist.
     */
    public async diarizeLast(): Promise<void> {
        if (this.state$.speechTurns.get().length === 0) {
            await this.restoreLastTranscription();
        }

        const speechTurns = this.state$.speechTurns.get();
        if (speechTurns.length === 0) {
            return;
        }

        this.state$.error.set(null);

        try {
            const reference = await this.therapistEnrollment.findVoiceReference();
            if (reference === null) {
                this.logger.debug('[EncounterTranscribe] diarization skipped', { reason: 'no enrolled therapist' });

                return;
            }

            const startedAt = Date.now();
            this.logger.debug('[EncounterTranscribe] diarization reference', {
                therapistUuid: reference.therapistUuid,
                biocodeLength: reference.biocode.projectedVector.length,
                biocodeHead: reference.biocode.projectedVector
                    .slice(0, 3)
                    .map((value) => Math.round(value * 1000) / 1000),
                matrixRows: reference.projectionMatrix.length,
                matrixCols: reference.projectionMatrix[0].length,
            });
            const diarizer = await this.encounterDiarizerFactory.create();
            const timedTexts = speechTurns.map((speechTurn) =>
                new TimedText(speechTurn.startTime, speechTurn.endTime, speechTurn.text),
            );
            const attributed = await diarizer.attributeSpeakers(
                timedTexts,
                this.lastTranscribedPath ?? this.datPath$.get(),
                reference,
            );
            const attributedTurns = speechTurns.map((speechTurn, index) =>
                EncounterTranscribe.withAttribution(speechTurn, attributed[index] as AttributedTimedText),
            );

            this.state$.speechTurns.set(attributedTurns);
            this.state$.diarized.set(attributedTurns.length > 0);
            await this.persistTranscription(this.lastTranscribedPath ?? this.datPath$.get(), attributedTurns);
            this.logger.debug('[EncounterTranscribe] diarized', {
                nbSpeechTurns: attributedTurns.length,
                therapistTexts: attributed.filter((unit) => unit.speakerLabel === EncounterDiarizer.THERAPIST).length,
                dilutedTexts: attributed.filter((unit) => unit.speakerConfidence < SpeakerTimeline.MEASURED_CONFIDENCE)
                    .length,
                elapsedMs: Date.now() - startedAt,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[EncounterTranscribe] diarization failed', { message });
        }
    }

    /** Rebuilds one speechTurn with its diarization outcome (label + speaker confidence). */
    private static withAttribution(speechTurn: SpeechTurn, attribution: AttributedTimedText): SpeechTurn {
        return new SpeechTurn(
            speechTurn.id,
            speechTurn.startTime,
            speechTurn.endTime,
            speechTurn.text,
            attribution.speakerLabel,
            speechTurn.confidence,
            speechTurn.languageTag,
            attribution.speakerConfidence,
        );
    }

    private async resolveTherapistUuid(): Promise<string> {
        const therapist = await this.therapistRepository.findCurrent();
        if (therapist == null) {
            throw new NoActiveTherapistException();
        }

        return therapist.getUuid();
    }

    /** The imposed transcript language: the therapist's working language until the
        encounter carries its own. */
    private async getEncounterLanguage(): Promise<string> {
        const therapist = await this.therapistRepository.findCurrent();

        return therapist?.getDefaultLanguageTag() ?? Therapist.DEFAULT_LANGUAGE_TAG;
    }

    /** Records the transcription result; the encounter is created on first transcription of the file. */
    private async persistTranscription(encryptedPath: string, speechTurns: SpeechTurn[]): Promise<void> {
        const encounter = await this.encounterRepository.recordTranscription(
            encryptedPath,
            speechTurns,
            await this.resolveTherapistUuid(),
            this.lastAsrModelName,
            this.lastAsrModelVersion,
        );
        this.encounterUuid$.set(encounter.getUuid());
        this.logger.debug('[EncounterTranscribe] persisted transcription', {
            encounterUuid: encounter.getUuid(),
            nbSpeechTurns: speechTurns.length,
        });
    }

    /** Reloads the last persisted transcription into the state after a JS reload
     * wiped it; nothing to restore (no encounter, empty transcription, no audio
     * path) is a silent no-op. */
    private async restoreLastTranscription(): Promise<void> {
        const encounter = await this.encounterRepository.findLatest();
        if (encounter === null) {
            return;
        }

        const transcription = await this.encounterRepository.findTranscriptionOf(encounter);
        if (transcription === null || transcription.getSpeechTurns().length === 0) {
            return;
        }

        const encryptedPath = encounter.getEncryptedAudioPaths()[0] ?? null;
        if (encryptedPath === null) {
            return;
        }

        this.lastTranscribedPath = encryptedPath;
        this.lastAsrModelName = transcription.getModelName();
        this.lastAsrModelVersion = transcription.getModelVersion();
        this.datPath$.set(encryptedPath);
        this.encounterUuid$.set(encounter.getUuid());
        this.state$.speechTurns.set(transcription.getSpeechTurns());
        this.logger.debug('[EncounterTranscribe] restored transcription from storage', {
            encounterUuid: encounter.getUuid(),
            nbSpeechTurns: transcription.getSpeechTurns().length,
        });
    }

    private static createDefaultDatPath(): string {
        return `${Paths.document.uri.replace('file://', '')}${EncounterTranscribe.DEFAULT_DAT_FILE_NAME}`;
    }
}

Container.register(
    EncounterTranscribe,
    () =>
        new EncounterTranscribe(
            Container.get(StreamTranscriberFactory),
            Container.get(EncounterDiarizerFactory),
            Container.get(TherapistEnrollment),
            Container.get(TherapistRepository),
            Container.get(AppLogger),
            Container.get(EncounterRepository),
        ),
);
