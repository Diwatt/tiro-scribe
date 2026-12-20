import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';
import { WhisperLoadedModel } from './Value/WhisperLoadedModel';
import { WhisperContractReader } from './WhisperContractReader';
import { WhisperDecoder } from './WhisperDecoder';
import { WhisperEncoder } from './WhisperEncoder';

/**
 * WhisperModel – The loaded Whisper pair: one encoder program (audio to
 * numbers) and one stateful decoder program (memorize the encoded audio,
 * then score the next token over and over), held behind their contract. It
 * owns the load/dispose lifecycle and composes the two machine operations
 * (WhisperEncoder, WhisperDecoder); it runs none itself.
 */
export class WhisperModel {
    private loaded: WhisperLoadedModel | null = null;

    public constructor(private readonly backend: ExecuTorchBackend) {}

    public async load(encoderPath: string, statePath: string): Promise<void> {
        if (this.loaded != null) {
            throw new ExecuTorchException('WhisperModel already holds loaded programs');
        }
        const encoderProgram = await this.backend.loadProgram(encoderPath);
        let stateProgram: ExecuTorchProgram;
        try {
            stateProgram = await this.backend.loadProgram(statePath);
        } catch (error: unknown) {
            encoderProgram.dispose();
            throw error;
        }
        this.loadPrograms(encoderProgram, stateProgram);
    }

    /** Adopts already-loaded programs, validates their contract and composes
     * the encoder/decoder pair, synchronously. A failure leaves no half-loaded
     * pair and releases both programs it took ownership of. */
    public loadPrograms(encoderProgram: ExecuTorchProgram, stateProgram: ExecuTorchProgram): void {
        if (this.loaded != null) {
            throw new ExecuTorchException('WhisperModel already holds loaded programs');
        }
        let encoder: WhisperEncoder | null = null;
        try {
            const contract = new WhisperContractReader().readContract(encoderProgram, stateProgram);
            encoder = new WhisperEncoder(this.backend, encoderProgram, contract);
            const decoder = new WhisperDecoder(this.backend, stateProgram, contract);
            this.loaded = new WhisperLoadedModel(
                contract,
                decoder,
                encoder,
                encoderProgram,
                stateProgram.runtimeThreadCount ?? encoderProgram.runtimeThreadCount,
                stateProgram,
            );
        } catch (error: unknown) {
            encoder?.dispose();
            encoderProgram.dispose();
            stateProgram.dispose();
            throw error;
        }
    }

    public dispose(): void {
        const loaded = this.loaded;
        this.loaded = null;
        if (loaded == null) {
            return;
        }
        loaded.encoder.dispose();
        loaded.decoder.dispose();
        loaded.encoderProgram.dispose();
        loaded.stateProgram.dispose();
    }

    public getDecoder(): WhisperDecoder {
        return this.requireLoaded().decoder;
    }

    public getEncoder(): WhisperEncoder {
        return this.requireLoaded().encoder;
    }

    public getNbMemorySlots(): number {
        return this.requireLoaded().contract.nbMemorySlots;
    }

    /** The threadpool size the native layer reports at load: the decoding
     * counters only compare between runs with the same value. Null before the
     * first load or when the native payload does not expose it. */
    public getRuntimeThreadCount(): number | null {
        return this.loaded?.runtimeThreadCount ?? null;
    }

    private requireLoaded(): WhisperLoadedModel {
        if (this.loaded == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.loaded;
    }
}
