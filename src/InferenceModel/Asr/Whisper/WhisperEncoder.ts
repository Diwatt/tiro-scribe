import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { WhisperModelContract } from './Value/WhisperModelContract';

/**
 * WhisperEncoder – The encoder program of a loaded Whisper pair: it turns one
 * frozen 30 s waveform into the encodings the state program memorizes. It
 * holds no state between calls: the seek is always 0, every segment encodes
 * from scratch.
 */
export class WhisperEncoder {
    /** The frozen model input: 30 s of float samples at 16 kHz. */
    public static readonly WAVEFORM_SAMPLES = 480_000;
    private static readonly SEEK_SHAPE: readonly number[] = [1];

    public constructor(
        private readonly backend: ExecuTorchBackend,
        private readonly program: ExecuTorchProgram,
        private readonly contract: WhisperModelContract,
    ) {}

    /** Encodes the full segment (float samples within [-1, 1]) and returns the encodings. The encode
     * runs on the native worker thread (executeAsync): the JS thread stays responsive meanwhile. */
    public async encode(waveform: Float32Array): Promise<Float32Array> {
        if (waveform.length !== WhisperEncoder.WAVEFORM_SAMPLES) {
            throw new ExecuTorchException(
                `Whisper encode expects ${WhisperEncoder.WAVEFORM_SAMPLES} samples, got ${waveform.length}`,
            );
        }

        const waveformTensor = this.backend.createTensor('float32', [WhisperEncoder.WAVEFORM_SAMPLES], waveform);
        const seekTensor = this.backend.createTensor('int64', WhisperEncoder.SEEK_SHAPE, new BigInt64Array([0n]));
        const encodingsTensor = this.backend.createTensor(this.contract.encodingsDtype, this.contract.encodingsShape);

        try {
            await this.program.executeAsync(WhisperModelContract.ENCODER_METHOD, [waveformTensor, seekTensor], [encodingsTensor]);

            return this.readFloat32(encodingsTensor);
        } finally {
            waveformTensor.dispose();
            seekTensor.dispose();
            encodingsTensor.dispose();
        }
    }

    private readFloat32(tensor: ExecuTorchTensor): Float32Array {
        const size = tensor.shape.reduce((product, dimension) => product * dimension, 1);
        const destination = new Float32Array(size);
        const result = tensor.getData(destination);
        if (!(result instanceof Float32Array)) {
            throw new ExecuTorchException(
                `ExecuTorch method '${WhisperModelContract.ENCODER_METHOD}' returned an unexpected output type`,
            );
        }

        return result;
    }
}
