import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { DecoderStepBuffer } from './Decoding/DecoderStepBuffer';
import { NextTokenScoreVector } from './Decoding/Value/NextTokenScoreVector';
import { WhisperModelContract } from './Value/WhisperModelContract';

/**
 * WhisperDecoder – the stateful decoder program of a loaded Whisper pair: it
 * memorizes one segment's encodings in-program (`fill_cross_kv`), then scores
 * the next token over and over (`decode_step`), so a run is strictly memorize
 * → steps. The step tensors are allocated once and rewritten at every step.
 */
export class WhisperDecoder {
    private static readonly TOKEN_SHAPE: readonly number[] = [1, 1];

    private readonly activeMaskTensor: ExecuTorchTensor;
    private readonly nextTokenStep: DecoderStepBuffer;
    private readonly positionTensor: ExecuTorchTensor;
    private readonly scoresTensor: ExecuTorchTensor;
    private readonly tokenTensor: ExecuTorchTensor;
    private readonly writeMaskTensor: ExecuTorchTensor;
    private isDisposed = false;

    public constructor(
        backend: ExecuTorchBackend,
        private readonly program: ExecuTorchProgram,
        private readonly contract: WhisperModelContract,
    ) {
        this.nextTokenStep = DecoderStepBuffer.create(
            contract.nbMemorySlots,
            WhisperDecoder.getSize(contract.scoresShape),
        );
        const createdTensors: ExecuTorchTensor[] = [];
        try {
            this.tokenTensor = backend.createTensor('int64', WhisperDecoder.TOKEN_SHAPE);
            createdTensors.push(this.tokenTensor);
            this.positionTensor = backend.createTensor('int64', WhisperDecoder.TOKEN_SHAPE);
            createdTensors.push(this.positionTensor);
            this.writeMaskTensor = backend.createTensor('float32', [contract.nbMemorySlots]);
            createdTensors.push(this.writeMaskTensor);
            this.activeMaskTensor = backend.createTensor('float32', [contract.nbMemorySlots]);
            createdTensors.push(this.activeMaskTensor);
            this.scoresTensor = backend.createTensor('float32', contract.scoresShape);
            createdTensors.push(this.scoresTensor);
        } catch (error: unknown) {
            for (const tensor of createdTensors) {
                tensor.dispose();
            }
            throw error;
        }
    }

    /** Writes the encodings into the in-program memory (`fill_cross_kv`). Returns
     * nothing by design: any declared output would be copied into JS for nothing. */
    public async prepareDecoding(encodings: ExecuTorchTensor): Promise<void> {
        await this.program.executeAsync(WhisperModelContract.FILL_METHOD, [encodings], []);
    }

    /** One next-token step (`decode_step`) scoring every possible next token; the
     * scores reuse one buffer, so consume them before the next step. */
    public async computeNextTokenScoreVector(token: number, position: number): Promise<NextTokenScoreVector> {
        const nbMemorySlots = this.contract.nbMemorySlots;
        if (position >= nbMemorySlots) {
            throw new ExecuTorchException(
                `next-token step position ${position} exceeds the program memory of ${nbMemorySlots} slots`,
            );
        }
        if (this.isDisposed) {
            throw new ExecuTorchException('Whisper decoder is disposed: reload the model');
        }
        this.nextTokenStep.prepare(token, position);
        this.tokenTensor.setData(this.nextTokenStep.getToken());
        this.positionTensor.setData(this.nextTokenStep.getPosition());
        this.writeMaskTensor.setData(this.nextTokenStep.getWriteMask());
        this.activeMaskTensor.setData(this.nextTokenStep.getActiveMask());

        await this.program.executeAsync(
            WhisperModelContract.STEP_METHOD,
            [this.tokenTensor, this.positionTensor, this.writeMaskTensor, this.activeMaskTensor],
            [this.scoresTensor],
        );
        const result = this.scoresTensor.getData(this.nextTokenStep.getScoresDestination());
        if (!(result instanceof Float32Array)) {
            throw new ExecuTorchException(
                `ExecuTorch method '${WhisperModelContract.STEP_METHOD}' returned an unexpected output type`,
            );
        }

        return new NextTokenScoreVector(result);
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.tokenTensor.dispose();
        this.positionTensor.dispose();
        this.writeMaskTensor.dispose();
        this.activeMaskTensor.dispose();
        this.scoresTensor.dispose();
    }

    private static getSize(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }
}
