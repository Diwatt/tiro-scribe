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
        this.workspace.zerosBuffer.fill(0);
        this.workspace.hiddenTensor.setData(this.workspace.zerosBuffer);
        this.workspace.cellTensor.setData(this.workspace.zerosBuffer);
    }

    /** Feeds one token and returns the prediction state; the hidden state
     * advances in place for the next step. The returned buffer is reused. */
    public async step(tokenId: number): Promise<Float32Array> {
        if (this.isDisposed) {
            throw new ExecuTorchException('Parakeet decoder is disposed: reload the model');
        }
        this.workspace.tokenBuffer[0] = BigInt(tokenId);
        this.workspace.tokenTensor.setData(this.workspace.tokenBuffer);
        await this.program.executeAsync(
            ParakeetModelContract.FORWARD_METHOD,
            [this.workspace.tokenTensor, this.workspace.hiddenTensor, this.workspace.cellTensor],
            [this.workspace.predictionTensor, this.workspace.hiddenNextTensor, this.workspace.cellNextTensor],
        );
        this.workspace.predictionTensor.getData(this.workspace.predictionBuffer);
        this.workspace.hiddenNextTensor.getData(this.workspace.hiddenNextBuffer);
        this.workspace.cellNextTensor.getData(this.workspace.cellNextBuffer);
        this.workspace.hiddenTensor.setData(this.workspace.hiddenNextBuffer);
        this.workspace.cellTensor.setData(this.workspace.cellNextBuffer);

        return this.workspace.predictionBuffer;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.workspace.tokenTensor.dispose();
        this.workspace.hiddenTensor.dispose();
        this.workspace.cellTensor.dispose();
        this.workspace.predictionTensor.dispose();
        this.workspace.hiddenNextTensor.dispose();
        this.workspace.cellNextTensor.dispose();
    }
}
