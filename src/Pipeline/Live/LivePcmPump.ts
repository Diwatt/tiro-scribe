import { type LivePcmChunk, type LivePcmStreamReader, SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { Clock } from '../Clock';
import { SystemClock } from '../SystemClock';
import { LivePhraseCutter } from './LivePhraseCutter';

/**
 * LivePcmPump - owns the live capture stream: opens it and pulls every lot
 * into the live cutter, so the VAD advances during the capture.
 */
export class LivePcmPump {
    private static readonly FINAL_PULL_TIMEOUT_MS = 2_000;

    private static readonly IDLE_PULL_DELAY_MS = 100;

    private cutter: LivePhraseCutter | null = null;
    private isRunning = false;
    private loopPromise: Promise<void> | null = null;
    private reader: LivePcmStreamReader | null = null;

    public constructor(
        private readonly createCutter: () => LivePhraseCutter,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
    ) {}

    /** Creates the cutter and opens the stream before the recorder starts, so
     * the very first sample lands in the queue. */
    public async prepare(): Promise<void> {
        this.cutter = this.createCutter();
        await this.cutter.prepare();
        try {
            this.reader = await SecureRecorder.openLivePcmStream();
        } catch (error: unknown) {
            this.logger.debug('[LivePcmPump] live stream unavailable', {
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }

    public async startFor(encounter: Encounter): Promise<void> {
        if (this.isRunning || this.reader === null || this.cutter === null) {
            return;
        }
        await this.cutter.startFor(encounter);
        this.isRunning = true;
        this.loopPromise = this.pullLoop();
    }

    /** Closes the stream and lets the cutter flush; the bound keeps a stop or an
     * abandoned session from ever hanging the recorder. */
    public async finish(): Promise<void> {
        await Promise.race([
            this.loopPromise ?? Promise.resolve(),
            this.clock.sleep(LivePcmPump.FINAL_PULL_TIMEOUT_MS),
        ]);
        this.isRunning = false;
        await this.cutter?.finish();
        const reader = this.reader;
        this.reader = null;
        this.cutter = null;
        if (reader !== null) {
            try {
                await reader.close();
            } catch {
                // the consumer already abandoned the stream
            }
        }
    }

    private async dispatch(chunk: LivePcmChunk): Promise<void> {
        try {
            await this.cutter?.consume(chunk);
        } catch (error: unknown) {
            this.logger.debug('[LivePcmPump] live vad chunk dropped', {
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }

    private async pullLoop(): Promise<void> {
        try {
            while (this.isRunning && this.reader !== null) {
                const chunk = await this.reader.readNext();
                if (chunk.kind === 'ended') {
                    return;
                }
                if (chunk.kind === 'idle') {
                    await this.clock.sleep(LivePcmPump.IDLE_PULL_DELAY_MS);
                    continue;
                }
                await this.dispatch(chunk);
            }
        } catch (error: unknown) {
            this.logger.error('[LivePcmPump] live stream stopped on error', {
                message: error instanceof Error ? error.message : String(error),
            });
        } finally {
            this.isRunning = false;
        }
    }
}

Container.register(
    LivePcmPump,
    () => new LivePcmPump(Container.factory(LivePhraseCutter), Container.get(SystemClock), Container.get(AppLogger)),
);
