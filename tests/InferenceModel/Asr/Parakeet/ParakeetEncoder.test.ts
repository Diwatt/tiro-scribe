import { ExecuTorchException } from '@/Exception';
import { ParakeetContractReader, ParakeetEncoder, ParakeetModel } from '@/InferenceModel/Asr';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';
import { ParakeetTestBackend } from '../../../helpers/ParakeetTestBackend';

const makeEncoder = async (backend: ParakeetTestBackend): Promise<ParakeetEncoder> => {
    const model = new ParakeetModel(backend);
    await model.load('/bundle/encoder.pte', '/bundle/decoder.pte', '/bundle/joint.pte', ParakeetTestAssets.setting());

    return model.getEncoder();
};

describe(ParakeetEncoder, () => {
    it('encodes a fixed mel input and returns the encoder frames', async () => {
        const backend = new ParakeetTestBackend();
        const encoder = await makeEncoder(backend);
        const melValues = new Float32Array(ParakeetTestBackend.MEL_FRAMES * ParakeetTestBackend.MEL_BINS).fill(0.5);

        const encodings = await encoder.encode(melValues);

        expect(backend.nbEncodeCalls).toBe(1);
        expect(backend.lastEncoderInput?.length).toBe(melValues.length);
        expect(backend.lastEncoderInput?.[0]).toBe(0.5);
        expect(encodings.length).toBe(ParakeetTestBackend.NB_ENCODER_FRAMES * ParakeetTestBackend.HIDDEN_SIZE);
        expect(encodings[0]).toBe(0.25);
    });

    it('refuses a mel input with the wrong value count', async () => {
        const encoder = await makeEncoder(new ParakeetTestBackend());

        await expect(encoder.encode(new Float32Array(10))).rejects.toThrow(ExecuTorchException);
        await expect(encoder.encode(new Float32Array(10))).rejects.toThrow(/expects 1x2800x128 mel values/);
    });

    it('disposes the mel input when the encodings tensor allocation fails', async () => {
        const backend = new ParakeetTestBackend();
        backend.failCreateTensorAt = 2;
        const setting = ParakeetTestAssets.setting();
        const encoderProgram = await backend.loadProgram('/bundle/encoder.pte');
        const contract = new ParakeetContractReader().read(
            encoderProgram,
            await backend.loadProgram('/bundle/decoder.pte'),
            await backend.loadProgram('/bundle/joint.pte'),
            setting,
        );

        expect(() => ParakeetEncoder.create(backend, encoderProgram, contract)).toThrow('tensor allocation failed');
        expect(backend.nbDisposedTensors).toBe(1);
    });

    it('refuses to encode once disposed', async () => {
        const encoder = await makeEncoder(new ParakeetTestBackend());
        encoder.dispose();
        encoder.dispose();

        await expect(encoder.encode(new Float32Array(ParakeetTestBackend.MEL_FRAMES * ParakeetTestBackend.MEL_BINS))).rejects.toThrow(
            /encoder is disposed/,
        );
    });
});
