import type { ExecuTorchBackend, ExecuTorchDType, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { DecoderBufferSet } from './DecoderBufferSet';
import { DecoderTensorSet } from './DecoderTensorSet';
import type { ParakeetModelContract } from './ParakeetModelContract';

/**
 * ParakeetDecoderWorkspace - the native tensors and scratch buffers of one
 * Parakeet decoder step, allocated once when the bundle loads.
 */
export class ParakeetDecoderWorkspace {
    private static readonly TOKEN_SHAPE: readonly number[] = [1, 1];
    private static readonly TOKEN_LENGTH = 1;

    public constructor(
        public readonly tensors: DecoderTensorSet,
        public readonly buffers: DecoderBufferSet,
    ) {}

    public static allocate(backend: ExecuTorchBackend, contract: ParakeetModelContract): ParakeetDecoderWorkspace {
        const createdTensors: ExecuTorchTensor[] = [];
        try {
            const tokenTensor = ParakeetDecoderWorkspace.createTensor(
                backend,
                createdTensors,
                'int64',
                ParakeetDecoderWorkspace.TOKEN_SHAPE,
            );
            const hiddenTensor = ParakeetDecoderWorkspace.createTensor(
                backend,
                createdTensors,
                'float32',
                contract.hiddenStateShape,
            );
            const cellTensor = ParakeetDecoderWorkspace.createTensor(
                backend,
                createdTensors,
                'float32',
                contract.hiddenStateShape,
            );
            const predictionTensor = ParakeetDecoderWorkspace.createTensor(
                backend,
                createdTensors,
                'float32',
                contract.predictionShape,
            );
            const hiddenNextTensor = ParakeetDecoderWorkspace.createTensor(
                backend,
                createdTensors,
                'float32',
                contract.hiddenStateShape,
            );
            const cellNextTensor = ParakeetDecoderWorkspace.createTensor(
                backend,
                createdTensors,
                'float32',
                contract.hiddenStateShape,
            );
            const hiddenElements = ParakeetDecoderWorkspace.getNbElements(contract.hiddenStateShape);
            const predictionElements = ParakeetDecoderWorkspace.getNbElements(contract.predictionShape);

            return new ParakeetDecoderWorkspace(
                new DecoderTensorSet(
                    tokenTensor,
                    hiddenTensor,
                    cellTensor,
                    predictionTensor,
                    hiddenNextTensor,
                    cellNextTensor,
                ),
                new DecoderBufferSet(
                    new BigInt64Array(ParakeetDecoderWorkspace.TOKEN_LENGTH),
                    new Float32Array(predictionElements),
                    new Float32Array(hiddenElements),
                    new Float32Array(hiddenElements),
                    new Float32Array(hiddenElements),
                ),
            );
        } catch (error: unknown) {
            for (const tensor of createdTensors) {
                tensor.dispose();
            }
            throw error;
        }
    }

    private static createTensor(
        backend: ExecuTorchBackend,
        createdTensors: ExecuTorchTensor[],
        dtype: ExecuTorchDType,
        shape: readonly number[],
    ): ExecuTorchTensor {
        const tensor = backend.createTensor(dtype, shape);
        createdTensors.push(tensor);

        return tensor;
    }

    private static getNbElements(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }
}
