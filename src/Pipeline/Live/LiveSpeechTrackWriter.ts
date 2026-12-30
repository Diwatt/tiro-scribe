import {
    OnDeviceSpeech,
    SpeechEngine,
    type SpeechStatement,
    type SpeechSubscription,
    TranscriptionOptions,
} from 'on-device-speech';
import { Platform } from 'react-native';
import type { LivePcmChunk } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { SpeechTrackStatement } from '@/Entity/SpeechTrackStatement';
import { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import type { Clock } from '../Clock';
import { TrackMode } from '../Collation/Value/TrackMode';
import { SystemClock } from '../SystemClock';
import { LivePcmBatch } from './LivePcmBatch';
import { ErrorMessage } from '@/Exception';

/**
 * LiveSpeechTrackWriter - the native speech track of the live capture (J3.2 tranche B2):
 * it batches the PCM the pump hands it into 250 ms lots, feeds the OS engine,
 * injects silence on a capture gap and persists every finalized statement. The
 * gate is decided once, at the start: iOS SpeechTranscriber (complete), Android
 * 34+ SODA (partial), nothing elsewhere - a silent no-op that writes no track.
 * The OS engine runs outside ModelCache: it is never counted in freeExcept and
 * never stacks with Whisper or Gemma.
 */
export class LiveSpeechTrackWriter {
    public static readonly CHUNK_MS = 250;
    public static readonly SAMPLE_RATE_HZ = 16_000;
    public static readonly SOURCE_ID = 'speech-transcriber';

    private static readonly ANDROID_MIN_API = 34;

    private static readonly FINISH_TIMEOUT_MS = 2_000;

    private readonly batch: LivePcmBatch;
    private encounterId: string | null = null;
    private hasOrigin = false;
    private isRunning = false;
    private locale = '';
    private localSubscriptions: SpeechSubscription[] = [];
    private mode: TrackMode | null = null;
    private originMs = 0;
    private pending: Promise<void> = Promise.resolve();
    private resumeEndMs = 0;

    public constructor(
        private readonly speech: OnDeviceSpeech,
        private readonly repository: SpeechTrackStatementRepository,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
        private readonly os: string,
        private readonly osVersion: number,
    ) {
        this.batch = new LivePcmBatch(
            (LiveSpeechTrackWriter.SAMPLE_RATE_HZ * LiveSpeechTrackWriter.CHUNK_MS * 2) / 1000,
        );
    }

    /** Nothing to arm before the capture: the gate is read at start, when the
     * encounter and its language exist. */
    public async prepare(): Promise<void> {
        this.batch.reset();
    }

    /** One availability read decides the track mode; a missing pack or a device
     * below the matrix leaves the pass a silent no-op. */
    public async startFor(encounter: Encounter): Promise<void> {
        this.encounterId = encounter.getUuid();
        this.isRunning = true;
        this.batch.reset();
        this.hasOrigin = false;
        this.originMs = 0;
        this.mode = await this.getMode(encounter.getLanguageTag());
        if (this.mode === null) {
            this.logger.debug('[LiveSpeechTrackWriter] native speech absent on this device', {
                encounterUuid: this.encounterId,
                os: this.os,
            });

            return;
        }
        this.resumeEndMs = await this.repository.findLastEndMs(this.encounterId, LiveSpeechTrackWriter.SOURCE_ID);
        this.localSubscriptions = [await this.speech.onStatement((statement) => this.enqueuePersist(statement))];
        await this.speech.startStream(
            this.locale,
            new TranscriptionOptions(SpeechEngine.SpeechTranscriber, false, true, false),
        );
    }

    /** Buffered, never awaited by the pump: a slow engine slows its own chain,
     * never the vad pass that runs ahead of it. */
    public accept(chunk: LivePcmChunk): void {
        if (!this.isRunning || this.mode === null) {
            return;
        }
        if (chunk.kind === 'gap') {
            const nbSamples = chunk.nbSamples ?? 0;
            if (nbSamples > 0) {
                this.enqueue(async () => this.speech.pushSilenceSamples(nbSamples));
            }

            return;
        }
        if (chunk.kind !== 'samples' || chunk.data === undefined) {
            return;
        }
        if (!this.hasOrigin) {
            this.originMs = AudioFormat.getDurationMs(chunk.startSample ?? 0);
            this.hasOrigin = true;
        }
        const lot = this.batch.append(chunk.data);
        if (lot !== null) {
            this.enqueue(async () => this.speech.pushPcm(lot));
        }
    }

    /** Closes the engine run, tail included, and lets the end event land: the
     * statements already received stay persisted. */
    public async finish(): Promise<void> {
        this.isRunning = false;
        if (this.mode !== null && this.encounterId !== null) {
            const tail = this.batch.takeTail();
            if (tail.byteLength > 0) {
                this.enqueue(async () => this.speech.pushPcm(tail));
            }
            await this.pending;
            const end = this.speech.finishStream().catch((error: unknown) => this.logError(error));
            await Promise.race([end, this.clock.sleep(LiveSpeechTrackWriter.FINISH_TIMEOUT_MS)]);
        }
        for (const subscription of this.localSubscriptions) {
            subscription.remove();
        }
        this.localSubscriptions = [];
        this.locale = '';
        this.mode = null;
        this.encounterId = null;
    }

    private enqueue(task: () => Promise<void>): void {
        this.pending = this.pending.then(task).catch((error: unknown) => this.logError(error));
    }

    private enqueuePersist(statement: SpeechStatement): void {
        const encounterId = this.encounterId;
        const mode = this.mode;
        if (encounterId === null || mode === null || statement.endMs <= this.resumeEndMs) {
            return;
        }
        this.enqueue(async () =>
            this.repository.persistMany([
                SpeechTrackStatement.create(encounterId, LiveSpeechTrackWriter.SOURCE_ID, mode, this.originMs, statement),
            ]),
        );
    }

    private async getMode(locale: string): Promise<TrackMode | null> {
        try {
            const availability = await this.speech.getAvailability(locale, SpeechEngine.SpeechTranscriber);
            if (!availability.hasLocaleInstalled(locale) || !availability.isOnDeviceAvailable) {
                return null;
            }
            this.locale = LiveSpeechTrackWriter.resolveLocale(locale, availability.installedLanguages);
            if (this.os === 'ios') {
                return TrackMode.Complete;
            }
            if (this.os === 'android' && this.osVersion >= LiveSpeechTrackWriter.ANDROID_MIN_API) {
                return TrackMode.Partial;
            }

            return null;
        } catch (error: unknown) {
            this.logError(error);

            return null;
        }
    }

    /** The engine needs a region-qualified tag: the encounter carries the short
     * language (`fr`), the installed pack is `fr-FR`. */
    private static resolveLocale(locale: string, installed: readonly string[]): string {
        const language = locale.split('-')[0].toLowerCase();

        return (
            installed.find((candidate) => candidate.toLowerCase() === locale.toLowerCase()) ??
            installed.find((candidate) => candidate.toLowerCase().startsWith(language)) ??
            locale
        );
    }

    private logError(error: unknown): void {
        this.logger.debug('[LiveSpeechTrackWriter] native speech track stopped', {
            encounterUuid: this.encounterId,
            message: ErrorMessage.describe(error),
        });
    }
}

Container.register(
    LiveSpeechTrackWriter,
    () =>
        new LiveSpeechTrackWriter(
            new OnDeviceSpeech(),
            Container.get(SpeechTrackStatementRepository),
            Container.get(SystemClock),
            Container.get(AppLogger),
            Platform.OS,
            Number(Platform.Version),
        ),
);
