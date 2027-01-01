import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchParameter, ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';
import { WhisperModelContract } from './Value/WhisperModelContract';

/**
 * WhisperContractReader – The pre-flight check of a loaded encoder/state
 * program pair: both programs must declare exactly the inputs and outputs
 * our code allocates for, with fixed sizes. Any mismatch refuses the pair
 * at load time instead of failing silently during transcription.
 */
export class WhisperContractReader {
    public readContract(encoder: ExecuTorchProgram, state: ExecuTorchProgram): WhisperModelContract {
        const encodingsOutput = this.readEncodingsOutput(encoder);
        this.checkFillReturnsNothing(state);
        const nbMemorySlots = this.readNbMemorySlots(state);
        const scoresShape = this.readScoresShape(state);
        this.checkNoInGraphPolicy(state);

        return new WhisperModelContract(
            encodingsOutput.getDtype(),
            this.getFixedShape(encodingsOutput, WhisperModelContract.ENCODER_METHOD, encoder.path),
            nbMemorySlots,
            scoresShape,
        );
    }

    private getFixedShape(parameter: ExecuTorchParameter, label: string, path: string): readonly number[] {
        return parameter.getShape().map((dimension) => {
            if (!dimension.isConstant()) {
                throw new ExecuTorchException(`Program '${path}': ${label} declares a non-constant dimension`);
            }

            return dimension.getConstantValue();
        });
    }

    private readEncodingsOutput(encoder: ExecuTorchProgram): ExecuTorchParameter {
        return this.getTensorOutput(encoder.schemas.outputSchema, WhisperModelContract.ENCODER_METHOD, 0, encoder.path);
    }

    private readNbMemorySlots(state: ExecuTorchProgram): number {
        const stepInputs = this.getTensorInputs(state.schemas.inputSchema, WhisperModelContract.STEP_METHOD, state.path);
        const writeMaskInput = stepInputs[2];
        if (writeMaskInput == null || !writeMaskInput.isTensor()) {
            throw new ExecuTorchException(
                `State program '${state.path}': '${WhisperModelContract.STEP_METHOD}' input 2 must be the write_mask tensor`,
            );
        }
        const writeMaskShape = this.getFixedShape(
            writeMaskInput,
            `${WhisperModelContract.STEP_METHOD} input 2`,
            state.path,
        );
        const nbMemorySlots = writeMaskShape[0];
      
        if (nbMemorySlots === undefined) {
            throw new ExecuTorchException(
                `State program '${state.path}': '${WhisperModelContract.STEP_METHOD}' input 2 declares no dimension`,
            );
        }

        return nbMemorySlots;
    }

    private readScoresShape(state: ExecuTorchProgram): readonly number[] {
        const scoresOutput = this.getTensorOutput(
            state.schemas.outputSchema,
            WhisperModelContract.STEP_METHOD,
            0,
            state.path,
        );
        if (scoresOutput.getDtype() !== 'float32') {
            throw new ExecuTorchException(
                `State program '${state.path}': token scores must be float32 (got '${scoresOutput.getDtype()}')`,
            );
        }

        return this.getFixedShape(scoresOutput, WhisperModelContract.STEP_METHOD, state.path);
    }

    private getTensorInputs(
        schema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        methodName: string,
        path: string,
    ): readonly ExecuTorchParameter[] {
        const inputs = schema.get(methodName);
        if (inputs == null) {
            throw new ExecuTorchException(`Program '${path}' declares no method '${methodName}'`);
        }

        return inputs;
    }

    private getTensorOutput(
        schema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        methodName: string,
        index: number,
        path: string,
    ): ExecuTorchParameter {
        const parameter = schema.get(methodName)?.[index];
        if (parameter == null || !parameter.isTensor()) {
            throw new ExecuTorchException(`Program '${path}': ${methodName} output ${index} is not a tensor`);
        }

        return parameter;
    }

    private checkFillReturnsNothing(state: ExecuTorchProgram): void {
        const fillOutputs = state.schemas.outputSchema.get(WhisperModelContract.FILL_METHOD);
        if (fillOutputs == null) {
            throw new ExecuTorchException(
                `State program '${state.path}' declares no method '${WhisperModelContract.FILL_METHOD}'`,
            );
        }
        if (fillOutputs.some((parameter) => parameter.isTensor())) {
            throw new ExecuTorchException(
                `State program '${state.path}': fill_cross_kv must return no tensor (no-copy contract, RNE would ` +
                    `memcpy every declared output to JS) — re-export with a returnless fill_cross_kv`,
            );
        }
    }

    private checkNoInGraphPolicy(state: ExecuTorchProgram): void {
        if (state.schemas.outputSchema.has(WhisperModelContract.POLICY_METHOD)) {
            throw new ExecuTorchException(
                `State program '${state.path}' exposes '${WhisperModelContract.POLICY_METHOD}': the token choice lives in ` +
                    `TypeScript since the 17/11 decision — re-export the bundle without the in-graph policy`,
            );
        }
    }
}
