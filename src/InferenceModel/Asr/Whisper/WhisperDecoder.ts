import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';
import { DecoderStepBuffer } from './Decoding/DecoderStepBuffer';
import { NextTokenScoreVector } from './Decoding/Value/NextTokenScoreVector';
import { WhisperModelContract } from './Value/WhisperModelContract';

/**
 * WhisperDecoder – The stateful decoder program of a loaded Whisper pair: it
 * memorizes one segment's encodings inside the program (`fill_cross_kv`),
 * then scores the next token over and over (`decode_step`). The memory stays
 * inside the program between calls: a segment run is strictly memorize →
 * steps. The token choice lives in NextTokenPicker; TokenGenerator drives the loop.
 */
export class WhisperDecoder {
    private static readonly TOKEN_SHAPE: readonly number[] = [1, 1];

    private readonly nextTokenStep: DecoderStepBuffer;

    public constructor(
        private readonly backend: ExecuTorchBackend,
        private readonly program: ExecuTorchProgram,
        private readonly contract: WhisperModelContract,
    ) {
        this.nextTokenStep = DecoderStepBuffer.create(
            contract.nbMemorySlots,
            WhisperDecoder.getSizeOf(contract.scoresShape),
        );
    }

    /** Writes the encodings into the in-program memory (`fill_cross_kv`).
     * Returns nothing: the no-copy contract — RNE would memcpy any declared
     * output (~196 MB per segment) into JS for nothing. */
    public async prepareDecoding(encodings: Float32Array): Promise<void> {
        const inputTensor = this.backend.createTensor(
            this.contract.encodingsDtype,
            this.contract.encodingsShape,
            encodings,
        );

        try {
            await this.program.executeAsync(WhisperModelContract.FILL_METHOD, [inputTensor], []);
        } finally {
            inputTensor.dispose();
        }
    }

    /** One next-token step (`decode_step`): feeds the token at the given
     * position and returns the score of every possible next token — the token
     * rules apply before any pick. The scores reuse one buffer: consume them
     * before the next step. */
    public async computeNextTokenScoreVector(token: number, position: number): Promise<NextTokenScoreVector> {
        const nbMemorySlots = this.contract.nbMemorySlots;
        if (position >= nbMemorySlots) {
            throw new ExecuTorchException(
                `next-token step position ${position} exceeds the program memory of ${nbMemorySlots} slots`,
            );
        }
        const nextTokenStep = this.nextTokenStep;
        nextTokenStep.prepare(token, position);

        const tokenTensor = this.backend.createTensor('int64', WhisperDecoder.TOKEN_SHAPE, nextTokenStep.getToken());
        const positionTensor = this.backend.createTensor('int64', WhisperDecoder.TOKEN_SHAPE, nextTokenStep.getPosition());
        const writeMaskTensor = this.backend.createTensor('float32', [nbMemorySlots], nextTokenStep.getWriteMask());
        const activeMaskTensor = this.backend.createTensor('float32', [nbMemorySlots], nextTokenStep.getActiveMask());
        const scoresTensor = this.backend.createTensor('float32', this.contract.scoresShape);

        try {
            await this.program.executeAsync(
                WhisperModelContract.STEP_METHOD,
                [tokenTensor, positionTensor, writeMaskTensor, activeMaskTensor],
                [scoresTensor],
            );
            const result = scoresTensor.getData(nextTokenStep.getScoresDestination());
            if (!(result instanceof Float32Array)) {
                throw new ExecuTorchException(
                    `ExecuTorch method '${WhisperModelContract.STEP_METHOD}' returned an unexpected output type`,
                );
            }

            return new NextTokenScoreVector(result);
        } finally {
            tokenTensor.dispose();
            positionTensor.dispose();
            writeMaskTensor.dispose();
            activeMaskTensor.dispose();
            scoresTensor.dispose();
        }
    }

    private static getSizeOf(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }
}
