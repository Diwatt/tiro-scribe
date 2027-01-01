import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { WhisperModelContract } from './Value/WhisperModelContract';

/**
 * WhisperEncoder – the encoder program of a loaded Whisper pair: one frozen
 * 30 s waveform in, the encodings the state program memorizes out. It holds no
 * state between calls (the seek stays 0) and its tensors are reused across
 * segments; the encodings tensor goes straight to the state program.
 */
export class WhisperEncoder {
    /** The frozen model input: 30 s of float samples at 16 kHz. */
    public static readonly WAVEFORM_SAMPLES = 480_000;
    private static readonly SEEK_SHAPE: readonly number[] = [1];

    private readonly encodingsTensor: ExecuTorchTensor;
    private readonly seekTensor: ExecuTorchTensor;
    private readonly waveformTensor: ExecuTorchTensor;
    private isDisposed = false;

    public constructor(
        backend: ExecuTorchBackend,
        private readonly program: ExecuTorchProgram,
        contract: WhisperModelContract,
    ) {
        const createdTensors: ExecuTorchTensor[] = [];
        try {
            this.waveformTensor = backend.createTensor('float32', [WhisperEncoder.WAVEFORM_SAMPLES]);
            createdTensors.push(this.waveformTensor);
            this.seekTensor = backend.createTensor('int64', WhisperEncoder.SEEK_SHAPE, new BigInt64Array([0n]));
            createdTensors.push(this.seekTensor);
            this.encodingsTensor = backend.createTensor(contract.encodingsDtype, contract.encodingsShape);
            createdTensors.push(this.encodingsTensor);
        } catch (error: unknown) {
            for (const tensor of createdTensors) {
                tensor.dispose();
            }
            throw error;
        }
    }

    /** Encodes the full segment (float samples within [-1, 1]) on the native worker
     * thread and returns the encodings tensor, owned until dispose(). */
    public async encode(waveform: Float32Array): Promise<ExecuTorchTensor> {
        if (this.isDisposed) {
            throw new ExecuTorchException('Whisper encoder is disposed: reload the model');
        }
        if (waveform.length !== WhisperEncoder.WAVEFORM_SAMPLES) {
            throw new ExecuTorchException(
                `Whisper encode expects ${WhisperEncoder.WAVEFORM_SAMPLES} samples, got ${waveform.length}`,
            );
        }
        this.waveformTensor.setData(waveform);
        await this.program.executeAsync(
            WhisperModelContract.ENCODER_METHOD,
            [this.waveformTensor, this.seekTensor],
            [this.encodingsTensor],
        );

        return this.encodingsTensor;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.waveformTensor.dispose();
        this.seekTensor.dispose();
        this.encodingsTensor.dispose();
    }
}
