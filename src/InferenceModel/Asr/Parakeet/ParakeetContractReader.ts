import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchDType, ExecuTorchParameter, ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';
import { ParakeetModelContract } from './Value/ParakeetModelContract';
import type { ParakeetUltraSetting } from './Value/ParakeetUltraSetting';

/**
 * ParakeetContractReader - the pre-flight check of a loaded Parakeet
 * encoder/decoder/joint bundle: every program must declare exactly the tensors
 * and fixed shapes the engine allocates against, read from the bundle's own
 * settings. Any mismatch refuses the bundle at load time.
 */
export class ParakeetContractReader {
    public read(
        encoderProgram: ExecuTorchProgram,
        decoderProgram: ExecuTorchProgram,
        jointProgram: ExecuTorchProgram,
        setting: ParakeetUltraSetting,
    ): ParakeetModelContract {
        const encoderInputShape = [1, setting.geometry.melWindowFrames, setting.geometry.numMelBins];
        const encoderOutputShape = [1, setting.geometry.nbEncoderFrames, setting.geometry.decoderHiddenSize];
        const hiddenStateShape = [setting.geometry.numDecoderLayers, 1, setting.geometry.decoderHiddenSize];
        const predictionShape = [1, 1, setting.geometry.decoderHiddenSize];
        const jointOutputShape = [1, 1, setting.decoding.vocabSize + setting.decoding.nbDurationClasses];

        this.expectTensor(encoderProgram, 'input', 0, 'float32', encoderInputShape);
        this.expectTensor(encoderProgram, 'output', 0, 'float32', encoderOutputShape);
        this.expectTensor(decoderProgram, 'input', 0, 'int64', [1, 1]);
        this.expectTensor(decoderProgram, 'input', 1, 'float32', hiddenStateShape);
        this.expectTensor(decoderProgram, 'input', 2, 'float32', hiddenStateShape);
        this.expectTensor(decoderProgram, 'output', 0, 'float32', predictionShape);
        this.expectTensor(decoderProgram, 'output', 1, 'float32', hiddenStateShape);
        this.expectTensor(decoderProgram, 'output', 2, 'float32', hiddenStateShape);
        this.expectTensor(jointProgram, 'input', 0, 'float32', predictionShape);
        this.expectTensor(jointProgram, 'input', 1, 'float32', predictionShape);
        this.expectTensor(jointProgram, 'output', 0, 'float32', jointOutputShape);

        return new ParakeetModelContract(
            encoderInputShape,
            encoderOutputShape,
            hiddenStateShape,
            predictionShape,
            jointOutputShape,
        );
    }

    private expectTensor(
        program: ExecuTorchProgram,
        direction: 'input' | 'output',
        index: number,
        dtype: ExecuTorchDType,
        shape: readonly number[],
    ): void {
        const schema = direction === 'input' ? program.schemas.inputSchema : program.schemas.outputSchema;
        const label = `${ParakeetModelContract.FORWARD_METHOD} ${direction} ${index}`;
        const parameter = this.getTensor(schema, index, program.path, label);
        if (parameter.getDtype() !== dtype) {
            throw new ExecuTorchException(
                `Program '${program.path}': ${label} must be ${dtype} (got '${parameter.getDtype()}')`,
            );
        }
        const actualShape = this.getFixedShape(parameter, label, program.path);
        const hasSameShape =
            actualShape.length === shape.length &&
            actualShape.every((dimension, position) => dimension === shape[position]);
        if (!hasSameShape) {
            throw new ExecuTorchException(
                `Program '${program.path}': ${label} must be shaped [${shape.join(', ')}] (got [${actualShape.join(', ')}])`,
            );
        }
    }

    private getFixedShape(parameter: ExecuTorchParameter, label: string, path: string): readonly number[] {
        return parameter.getShape().map((dimension) => {
            if (!dimension.isConstant()) {
                throw new ExecuTorchException(`Program '${path}': ${label} declares a non-constant dimension`);
            }

            return dimension.getConstantValue();
        });
    }

    private getTensor(
        schema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        index: number,
        path: string,
        label: string,
    ): ExecuTorchParameter {
        const parameters = schema.get(ParakeetModelContract.FORWARD_METHOD);
        if (parameters == null) {
            throw new ExecuTorchException(
                `Program '${path}' declares no method '${ParakeetModelContract.FORWARD_METHOD}'`,
            );
        }
        const parameter = parameters[index];
        if (parameter == null || !parameter.isTensor()) {
            throw new ExecuTorchException(`Program '${path}': ${label} is not a tensor`);
        }

        return parameter;
    }
}
