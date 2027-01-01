import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';
import { ParakeetDecoderWorkspace } from './Value/ParakeetDecoderWorkspace';
import { ParakeetModelContract } from './Value/ParakeetModelContract';

/**
 * ParakeetDecoder - the LSTM decoder step of a loaded Parakeet bundle: one
 * previous token and the running hidden state produce the TDT prediction state.
 * The hidden and cell states reset to zero at every segment; the tensors are
 * allocated once at load and reused across steps.
 */
export class ParakeetDecoder {
    private isDisposed = false;

    private constructor(
        private readonly program: ExecuTorchProgram,
        private readonly workspace: ParakeetDecoderWorkspace,
    ) {}

    public static create(
        backend: ExecuTorchBackend,
        program: ExecuTorchProgram,
        contract: ParakeetModelContract,
    ): ParakeetDecoder {
        return new ParakeetDecoder(program, ParakeetDecoderWorkspace.allocate(backend, contract));
    }

    public async resetState(): Promise<void> {
        this.workspace.buffers.zeros.fill(0);
        this.workspace.tensors.hidden.setData(this.workspace.buffers.zeros);
        this.workspace.tensors.cell.setData(this.workspace.buffers.zeros);
    }

    /** Feeds one token and returns the prediction state; the hidden state
     * advances in place for the next step. The returned buffer is reused. */
    public async step(tokenId: number): Promise<Float32Array> {
        if (this.isDisposed) {
            throw new ExecuTorchException('Parakeet decoder is disposed: reload the model');
        }
        this.workspace.buffers.token[0] = BigInt(tokenId);
        this.workspace.tensors.token.setData(this.workspace.buffers.token);
        await this.program.executeAsync(
            ParakeetModelContract.FORWARD_METHOD,
            [this.workspace.tensors.token, this.workspace.tensors.hidden, this.workspace.tensors.cell],
            [this.workspace.tensors.prediction, this.workspace.tensors.hiddenNext, this.workspace.tensors.cellNext],
        );
        this.workspace.tensors.prediction.getData(this.workspace.buffers.prediction);
        this.workspace.tensors.hiddenNext.getData(this.workspace.buffers.hiddenNext);
        this.workspace.tensors.cellNext.getData(this.workspace.buffers.cellNext);
        this.workspace.tensors.hidden.setData(this.workspace.buffers.hiddenNext);
        this.workspace.tensors.cell.setData(this.workspace.buffers.cellNext);

        return this.workspace.buffers.prediction;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.workspace.tensors.token.dispose();
        this.workspace.tensors.hidden.dispose();
        this.workspace.tensors.cell.dispose();
        this.workspace.tensors.prediction.dispose();
        this.workspace.tensors.hiddenNext.dispose();
        this.workspace.tensors.cellNext.dispose();
    }
}
