import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';
import type { WhisperModelContract } from './Value/WhisperModelContract';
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
    /** The threadpool size the native layer reports at load: the decoding
     * counters only compare between runs with the same value. Null before the
     * first load or when the native payload does not expose it. */
    public runtimeThreadCount: number | null = null;

    private contract: WhisperModelContract | null = null;
    private decoder: WhisperDecoder | null = null;
    private encoder: WhisperEncoder | null = null;
    private encoderProgram: ExecuTorchProgram | null = null;
    private stateProgram: ExecuTorchProgram | null = null;

    public constructor(private readonly backend: ExecuTorchBackend) {}

    public async load(encoderPath: string, statePath: string): Promise<void> {
        if (this.encoderProgram != null || this.stateProgram != null) {
            throw new ExecuTorchException('WhisperModel already holds loaded programs');
        }

        this.loadPrograms(await this.backend.loadProgram(encoderPath), await this.backend.loadProgram(statePath));
    }

    /** Adopts already-loaded programs, validates their contract and composes
     * the encoder/decoder pair, synchronously. */
    public loadPrograms(encoderProgram: ExecuTorchProgram, stateProgram: ExecuTorchProgram): void {
        if (this.encoderProgram != null || this.stateProgram != null) {
            throw new ExecuTorchException('WhisperModel already holds loaded programs');
        }

        const contract = new WhisperContractReader().readContract(encoderProgram, stateProgram);
        this.encoderProgram = encoderProgram;
        this.stateProgram = stateProgram;
        this.contract = contract;
        this.encoder = new WhisperEncoder(this.backend, encoderProgram, contract);
        this.decoder = new WhisperDecoder(this.backend, stateProgram, contract);
        this.runtimeThreadCount = stateProgram.runtimeThreadCount ?? encoderProgram.runtimeThreadCount;
    }

    public dispose(): void {
        this.encoderProgram?.dispose();
        this.stateProgram?.dispose();
        this.encoderProgram = null;
        this.stateProgram = null;
        this.contract = null;
        this.encoder = null;
        this.decoder = null;
    }

    public getDecoder(): WhisperDecoder {
        if (this.decoder == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.decoder;
    }

    public getEncoder(): WhisperEncoder {
        if (this.encoder == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.encoder;
    }

    public getNbMemorySlots(): number {
        if (this.contract == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.contract.nbMemorySlots;
    }
}
