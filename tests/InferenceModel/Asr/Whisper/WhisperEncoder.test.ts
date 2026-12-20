import { ExecuTorchException } from '@/Exception';
import { WhisperEncoder, WhisperModel } from '@/InferenceModel/Asr';
import { WhisperTestBackend } from '../../../helpers/WhisperTestBackend';

const makeEncoder = async (backend: WhisperTestBackend): Promise<WhisperEncoder> => {
    const model = new WhisperModel(backend);
    await model.load('/tmp/whisper-turbo-encode.pte', '/tmp/whisper-turbo-state.pte');

    return model.getEncoder();
};

describe(WhisperEncoder, () => {
    it('returns the encodings tensor of the frozen segment', async () => {
        const encoder = await makeEncoder(new WhisperTestBackend());

        const encodings = await encoder.encode(new Float32Array(WhisperEncoder.WAVEFORM_SAMPLES));
        const destination = new Float32Array(160);
        encodings.getData(destination);

        // the test backend declares a [1, 10, 16] encodings shape, unwritten (zeros)
        expect(destination).toHaveLength(160);
        expect(destination.every((value) => value === 0)).toBe(true);
    });

    it('reuses the same encodings tensor across segments: no native allocation per encode', async () => {
        const backend = new WhisperTestBackend();
        const encoder = await makeEncoder(backend);
        const createdAtLoad = backend.nbCreatedTensors;

        const first = await encoder.encode(new Float32Array(WhisperEncoder.WAVEFORM_SAMPLES));
        const second = await encoder.encode(new Float32Array(WhisperEncoder.WAVEFORM_SAMPLES));

        expect(second).toBe(first);
        expect(backend.nbCreatedTensors).toBe(createdAtLoad);
    });

    it('refuses a waveform shorter than the frozen segment', async () => {
        const encoder = await makeEncoder(new WhisperTestBackend());

        await expect(encoder.encode(new Float32Array(100))).rejects.toThrow(ExecuTorchException);
    });

    it('releases the tensors created before an allocation failure', async () => {
        const backend = new WhisperTestBackend();
        backend.failCreateTensorAt = 2;
        const model = new WhisperModel(backend);

        await expect(model.load('/tmp/whisper-turbo-encode.pte', '/tmp/whisper-turbo-state.pte')).rejects.toThrow(
            'tensor allocation failed',
        );

        expect(backend.nbDisposedTensors).toBe(1);
        expect(backend.nbDisposedPrograms).toBe(2);
    });

    it('releases its three tensors on dispose and refuses to encode afterwards', async () => {
        const backend = new WhisperTestBackend();
        const encoder = await makeEncoder(backend);
        const created = backend.nbCreatedTensors;

        encoder.dispose();
        encoder.dispose();

        expect(backend.nbDisposedTensors).toBe(3);
        await expect(encoder.encode(new Float32Array(WhisperEncoder.WAVEFORM_SAMPLES))).rejects.toThrow(ExecuTorchException);
        expect(created).toBe(backend.nbCreatedTensors);
    });
});
