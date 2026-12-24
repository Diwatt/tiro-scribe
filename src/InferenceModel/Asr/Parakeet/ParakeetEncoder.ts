import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { ParakeetModelContract } from './Value/ParakeetModelContract';

/**
 * ParakeetEncoder - the encoder program of a loaded Parakeet bundle: one frozen
 * mel input (2800 x 128) becomes the encoder frames the TDT loop scores. The
 * input and output tensors are allocated once at load and reused across segments.
 */
export class ParakeetEncoder {
    private readonly encodingsBuffer: Float32Array;
    private readonly encodingsTensor: ExecuTorchTensor;
    private readonly melInputTensor: ExecuTorchTensor;
    private isDisposed = false;

    private constructor(
        private readonly program: ExecuTorchProgram,
        melInputTensor: ExecuTorchTensor,
        encodingsTensor: ExecuTorchTensor,
        encodingsBuffer: Float32Array,
    ) {
        this.melInputTensor = melInputTensor;
        this.encodingsTensor = encodingsTensor;
        this.encodingsBuffer = encodingsBuffer;
    }

    public static create(
        backend: ExecuTorchBackend,
        program: ExecuTorchProgram,
        contract: ParakeetModelContract,
    ): ParakeetEncoder {
        const melInputTensor = backend.createTensor('float32', contract.encoderInputShape);
        let encodingsTensor: ExecuTorchTensor;
        try {
            encodingsTensor = backend.createTensor('float32', contract.encoderOutputShape);
        } catch (error: unknown) {
            melInputTensor.dispose();
            throw error;
        }
        const encodingsBuffer = new Float32Array(ParakeetEncoder.getNbElementsOf(contract.encoderOutputShape));

        return new ParakeetEncoder(program, melInputTensor, encodingsTensor, encodingsBuffer);
    }

    /** Encodes the mel input and returns the encoder frames in a buffer owned
     * by the encoder until the next encode: consume them before encoding again. */
    public async encode(melValues: Float32Array): Promise<Float32Array> {
        if (this.isDisposed) {
            throw new ExecuTorchException('Parakeet encoder is disposed: reload the model');
        }
        if (melValues.length !== this.melInputTensor.shape.reduce((product, size) => product * size, 1)) {
            throw new ExecuTorchException(
                `Parakeet encode expects ${this.melInputTensor.shape.join('x')} mel values, got ${melValues.length}`,
            );
        }
        this.melInputTensor.setData(melValues);
        await this.program.executeAsync(
            ParakeetModelContract.FORWARD_METHOD,
            [this.melInputTensor],
            [this.encodingsTensor],
        );
        this.encodingsTensor.getData(this.encodingsBuffer);

        return this.encodingsBuffer;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.melInputTensor.dispose();
        this.encodingsTensor.dispose();
    }

    private static getNbElementsOf(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }
}
