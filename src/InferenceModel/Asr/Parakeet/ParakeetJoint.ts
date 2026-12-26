import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { ParakeetModelContract } from './Value/ParakeetModelContract';

/**
 * ParakeetJoint - the joint network of a loaded Parakeet bundle: one prediction
 * state and one encoder frame produce the TDT logits (vocabulary tokens followed
 * by the duration classes). The three tensors are allocated once at load and
 * reused across steps; the logits buffer is reused until the next call.
 */
export class ParakeetJoint {
    private readonly encoderFrameTensor: ExecuTorchTensor;
    private readonly logitsBuffer: Float32Array;
    private readonly logitsTensor: ExecuTorchTensor;
    private readonly predictionTensor: ExecuTorchTensor;
    private isDisposed = false;

    private constructor(
        private readonly program: ExecuTorchProgram,
        predictionTensor: ExecuTorchTensor,
        encoderFrameTensor: ExecuTorchTensor,
        logitsTensor: ExecuTorchTensor,
        logitsBuffer: Float32Array,
    ) {
        this.predictionTensor = predictionTensor;
        this.encoderFrameTensor = encoderFrameTensor;
        this.logitsTensor = logitsTensor;
        this.logitsBuffer = logitsBuffer;
    }

    public static create(
        backend: ExecuTorchBackend,
        program: ExecuTorchProgram,
        contract: ParakeetModelContract,
    ): ParakeetJoint {
        const createdTensors: ExecuTorchTensor[] = [];
        try {
            const predictionTensor = backend.createTensor('float32', contract.predictionShape);
            createdTensors.push(predictionTensor);
            const encoderFrameTensor = backend.createTensor('float32', contract.predictionShape);
            createdTensors.push(encoderFrameTensor);
            const logitsTensor = backend.createTensor('float32', contract.jointOutputShape);
            createdTensors.push(logitsTensor);
            const logitsBuffer = new Float32Array(ParakeetJoint.getNbElementsOf(contract.jointOutputShape));

            return new ParakeetJoint(program, predictionTensor, encoderFrameTensor, logitsTensor, logitsBuffer);
        } catch (error: unknown) {
            for (const tensor of createdTensors) {
                tensor.dispose();
            }
            throw error;
        }
    }

    public async score(prediction: Float32Array, encoderFrame: Float32Array): Promise<Float32Array> {
        if (this.isDisposed) {
            throw new ExecuTorchException('Parakeet joint is disposed: reload the model');
        }
        if (prediction.length !== this.predictionTensor.shape.reduce((product, size) => product * size, 1)) {
            throw new ExecuTorchException(
                `Parakeet joint expects a ${this.predictionTensor.shape.join('x')} prediction state, got ${prediction.length} values`,
            );
        }
        if (encoderFrame.length !== this.encoderFrameTensor.shape.reduce((product, size) => product * size, 1)) {
            throw new ExecuTorchException(
                `Parakeet joint expects a ${this.encoderFrameTensor.shape.join('x')} encoder frame, got ${encoderFrame.length} values`,
            );
        }
        this.predictionTensor.setData(prediction);
        this.encoderFrameTensor.setData(encoderFrame);
        await this.program.executeAsync(
            ParakeetModelContract.FORWARD_METHOD,
            [this.predictionTensor, this.encoderFrameTensor],
            [this.logitsTensor],
        );
        this.logitsTensor.getData(this.logitsBuffer);

        return this.logitsBuffer;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.predictionTensor.dispose();
        this.encoderFrameTensor.dispose();
        this.logitsTensor.dispose();
    }

    private static getNbElementsOf(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }
}
