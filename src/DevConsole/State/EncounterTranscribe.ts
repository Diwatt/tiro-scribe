import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Encounter, EncounterStatus, type SpeechTurn } from '@/Entity';
import { Therapist } from '@/Entity/Therapist';
import { NoActiveTherapistException } from '@/Exception';
import { SpeakerId } from '@/InferenceModel/Model';
import { Runtime } from '@/InferenceModel/Runtime';
import { Biocode } from '@/InferenceModel/Speaker';
import { ProjectionMatrixFactory } from '@/Math/ProjectionMatrixFactory';
import { EncounterDiarizerFactory, StreamTranscriberFactory } from '@/Pipeline';
import { EncounterRepository } from '@/Repository';
import { MasterKeyVault } from '@/Security/MasterKeyVault';
import { EncounterTranscribeSnapshot } from '../Data/EncounterTranscribeSnapshot';

dayjs.extend(utc);

/**
 * EncounterTranscribe – Dev-console runner for the pull pipeline: opens a
 * native reader on the encrypted encounter recording (.dat), frames VAD
 * windows and transcribes every speech segment into speechTurns via the
 * StreamTranscriber. The diarize step replays the stream a second time and
 * labels the speechTurns patient/therapist against the enrolled therapist
 * biocode.
 */
export class EncounterTranscribe {
    private static readonly DEFAULT_DAT_FILE_NAME = 'speech_thomas_16k.dat';
    public static readonly ASR_MODEL_NAME = 'parakeet-tdt-0.6b-v3-int8';
    public static readonly ASR_MODEL_VERSION = '3.1';

    public readonly state$ = observable(EncounterTranscribeSnapshot.create());
    public readonly datPath$ = observable(EncounterTranscribe.createDefaultDatPath());
    public readonly encounterUuid$ = observable<string | null>(null);

    private lastTranscribedPath: string | null = null;

    public constructor(
        private readonly transcriberFactory: StreamTranscriberFactory = Container.get(StreamTranscriberFactory),
        private readonly encounterDiarizerFactory: EncounterDiarizerFactory = Container.get(EncounterDiarizerFactory),
        private readonly projectionMatrixFactory: ProjectionMatrixFactory = Container.get(ProjectionMatrixFactory),
        private readonly masterKeyVault: MasterKeyVault = Container.get(MasterKeyVault),
        private readonly runtime: Runtime = Container.get(Runtime),
        private readonly logger: AppLogger = Container.get(AppLogger),
        private readonly encounterRepository: EncounterRepository = Container.get(EncounterRepository),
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
            const transcription = await transcriber.transcribe(encryptedPath);
            this.lastTranscribedPath = encryptedPath;
            const elapsedMs = Date.now() - startedAt;

            this.state$.speechTurns.set(transcription.speechTurns);
            this.state$.timings.set(transcription.timings);
            this.state$.elapsedMs.set(elapsedMs);
            await this.persistTranscription(encryptedPath, transcription.speechTurns);
            this.logger.debug('[EncounterTranscribe] done', {
                nbSpeechTurns: transcription.speechTurns.length,
                elapsedMs,
                decryptMs: transcription.timings.getDecryptMs(),
                vadMs: transcription.timings.getVadMs(),
                asrMs: transcription.timings.getAsrMs(),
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
     * stream, embed every segment and label it patient/therapist against the
     * enrolled therapist biocode. No-op without an enrolled therapist.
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
            const therapist = await this.findTherapistWithBiocode();
            if (therapist === null) {
                this.logger.debug('[EncounterTranscribe] diarization skipped', { reason: 'no enrolled therapist' });

                return;
            }

            const startedAt = Date.now();
            const masterKey = await this.masterKeyVault.load(therapist.uuid);
            const speakerId = await this.runtime.getModel<SpeakerId>(SpeakerId.CAPABILITY);
            const projectionMatrix = this.projectionMatrixFactory.create(masterKey, speakerId.getConfig().embeddingDim);
            this.logger.debug('[EncounterTranscribe] diarization key', {
                uuid: therapist.uuid,
                biocodeLength: therapist.getBiocode().length,
                biocodeHead: therapist
                    .getBiocode()
                    .slice(0, 3)
                    .map((value) => Math.round(value * 1000) / 1000),
                matrixRows: projectionMatrix.length,
                matrixCols: projectionMatrix[0].length,
                keyFingerprint: EncounterTranscribe.keyFingerprint(masterKey),
            });
            const diarizer = await this.encounterDiarizerFactory.create();
            const therapistBiocode = new Biocode(therapist.getBiocode(), 1, dayjs.utc());
            const diarization = await diarizer.labelSpeechTurns(
                speechTurns,
                this.lastTranscribedPath ?? this.datPath$.get(),
                therapistBiocode,
                projectionMatrix,
            );

            this.state$.speechTurns.set([...speechTurns]);
            this.state$.diarized.set(diarization.nbMatched > 0);
            await this.persistTranscription(this.lastTranscribedPath ?? this.datPath$.get(), [...speechTurns]);
            this.logger.debug('[EncounterTranscribe] diarized', {
                nbSpeechTurns: diarization.nbSpeechTurns,
                matchedCount: diarization.nbMatched,
                therapistSegments: diarization.nbTherapistSegments,
                patientSegments: diarization.nbPatientSegments,
                elapsedMs: Date.now() - startedAt,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[EncounterTranscribe] diarization failed', { message });
        }
    }

    private async findTherapistWithBiocode(): Promise<Therapist | null> {
        const therapists = await Database.getEntityManager().getRepository(Therapist).findAll();

        return therapists.find((therapist) => therapist.getBiocode().length > 0) ?? null;
    }

    /** Persists the encounter (created on first transcription of the file) and its transcription result. */
    private async persistTranscription(encryptedPath: string, speechTurns: SpeechTurn[]): Promise<void> {
        const existing = await this.encounterRepository.findByEncryptedAudioPath(encryptedPath);
        const encounter =
            existing ??
            new Encounter({
                encryptedAudioPaths: [encryptedPath],
                status: EncounterStatus.ToProcess,
                totalDuration: EncounterTranscribe.audioDurationMs(speechTurns),
                therapistId: await this.resolveTherapistUuid(),
            });
        encounter.setStatus(EncounterStatus.Completed);
        encounter.setUpdatedAt(dayjs.utc());
        await this.encounterRepository.persist(encounter);
        await this.encounterRepository.recordTranscription(
            encounter,
            speechTurns,
            EncounterTranscribe.ASR_MODEL_NAME,
            EncounterTranscribe.ASR_MODEL_VERSION,
        );
        this.encounterUuid$.set(encounter.getUuid());
        this.logger.debug('[EncounterTranscribe] persisted transcription', {
            encounterUuid: encounter.getUuid(),
            nbSpeechTurns: speechTurns.length,
        });
    }

    /** Reloads the last persisted transcription into the state after a JS reload wiped it. */
    private async restoreLastTranscription(): Promise<boolean> {
        const encounter = await this.encounterRepository.findLatest();
        if (encounter === null) {
            return false;
        }

        const transcription = await this.encounterRepository.findTranscriptionOf(encounter);
        if (transcription === null || transcription.getSpeechTurns().length === 0) {
            return false;
        }

        const encryptedPath = encounter.getEncryptedAudioPaths()[0] ?? null;
        if (encryptedPath === null) {
            return false;
        }

        this.lastTranscribedPath = encryptedPath;
        this.datPath$.set(encryptedPath);
        this.encounterUuid$.set(encounter.getUuid());
        this.state$.speechTurns.set(transcription.getSpeechTurns());
        this.logger.debug('[EncounterTranscribe] restored transcription from storage', {
            encounterUuid: encounter.getUuid(),
            nbSpeechTurns: transcription.getSpeechTurns().length,
        });

        return true;
    }

    /** The encounter row references the therapist (FK); the dev-console runner binds to the first enrolled therapist. */
    private async resolveTherapistUuid(): Promise<string> {
        const therapist = await this.findTherapistWithBiocode();
        if (therapist === null) {
            throw new NoActiveTherapistException();
        }

        return therapist.getUuid();
    }

    private static audioDurationMs(speechTurns: SpeechTurn[]): number {
        return speechTurns.reduce((maxDuration, turn) => Math.max(maxDuration, turn.endTime), 0);
    }

    private static createDefaultDatPath(): string {
        return `${Paths.document.uri.replace('file://', '')}${EncounterTranscribe.DEFAULT_DAT_FILE_NAME}`;
    }

    /** Diagnostic-only deterministic fingerprint (length + rolling hash), no secret material. */
    private static keyFingerprint(secret: string): string {
        let hash = 0;
        for (let index = 0; index < secret.length; index += 1) {
            hash = (hash * 31 + secret.charCodeAt(index)) % 1000000007;
        }

        return `len=${secret.length} hash=${hash}`;
    }
}

Container.register(EncounterTranscribe, () => new EncounterTranscribe());
