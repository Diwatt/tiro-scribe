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

        // the test backend declares a [1, 10, 16] encodings shape, unwritten (zeros)
        expect(encodings).toHaveLength(160);
        expect(encodings.every((value) => value === 0)).toBe(true);
    });

    it('refuses a waveform shorter than the frozen segment', async () => {
        const encoder = await makeEncoder(new WhisperTestBackend());

        await expect(encoder.encode(new Float32Array(100))).rejects.toThrow(ExecuTorchException);
    });
});
