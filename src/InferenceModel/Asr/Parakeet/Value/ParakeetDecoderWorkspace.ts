import type { ExecuTorchBackend, ExecuTorchDType, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import type { ParakeetModelContract } from './ParakeetModelContract';

/**
 * ParakeetDecoderWorkspace - the native tensors and scratch buffers of one
 * Parakeet decoder step, allocated once when the bundle loads.
 */
export class ParakeetDecoderWorkspace {
    private static readonly TOKEN_SHAPE: readonly number[] = [1, 1];
    private static readonly TOKEN_LENGTH = 1;

    public constructor(
        public readonly tokenTensor: ExecuTorchTensor,
        public readonly tokenBuffer: BigInt64Array,
        public readonly hiddenTensor: ExecuTorchTensor,
        public readonly cellTensor: ExecuTorchTensor,
        public readonly predictionTensor: ExecuTorchTensor,
        public readonly hiddenNextTensor: ExecuTorchTensor,
        public readonly cellNextTensor: ExecuTorchTensor,
        public readonly predictionBuffer: Float32Array,
        public readonly hiddenNextBuffer: Float32Array,
        public readonly cellNextBuffer: Float32Array,
        public readonly zerosBuffer: Float32Array,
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
            const hiddenElements = ParakeetDecoderWorkspace.getNbElementsOf(contract.hiddenStateShape);
            const predictionElements = ParakeetDecoderWorkspace.getNbElementsOf(contract.predictionShape);

            return new ParakeetDecoderWorkspace(
                tokenTensor,
                new BigInt64Array(ParakeetDecoderWorkspace.TOKEN_LENGTH),
                hiddenTensor,
                cellTensor,
                predictionTensor,
                hiddenNextTensor,
                cellNextTensor,
                new Float32Array(predictionElements),
                new Float32Array(hiddenElements),
                new Float32Array(hiddenElements),
                new Float32Array(hiddenElements),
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

    private static getNbElementsOf(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }
}
