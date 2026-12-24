import { ExecuTorchException } from '@/Exception';
import { ParakeetContractReader, ParakeetDecoder, ParakeetDecoderWorkspace, ParakeetModel } from '@/InferenceModel/Asr';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';
import { ParakeetTestBackend } from '../../../helpers/ParakeetTestBackend';

const makeDecoder = async (backend: ParakeetTestBackend): Promise<ParakeetDecoder> => {
    const model = new ParakeetModel(backend);
    await model.load('/bundle/encoder.pte', '/bundle/decoder.pte', '/bundle/joint.pte', ParakeetTestAssets.setting());

    return model.getDecoder();
};

describe(ParakeetDecoder, () => {
    it('feeds one token per step and advances the hidden state in place', async () => {
        const backend = new ParakeetTestBackend();
        const decoder = await makeDecoder(backend);
        await decoder.resetState();

        const prediction = await decoder.step(42);

        expect(backend.decoderTokens).toEqual([42]);
        expect(prediction.length).toBe(ParakeetTestBackend.HIDDEN_SIZE);
        expect(prediction[0]).toBe(42);
        expect(backend.decoderHiddenSums[0]).toBe(0);
    });

    it('carries the hidden state into the next step', async () => {
        const backend = new ParakeetTestBackend();
        const decoder = await makeDecoder(backend);
        await decoder.resetState();

        await decoder.step(42);
        await decoder.step(43);

        expect(backend.decoderHiddenSums[1]).toBe(
            ParakeetTestBackend.NB_LAYERS * ParakeetTestBackend.HIDDEN_SIZE,
        );
    });

    it('resets the hidden state to zero at the start of a new segment', async () => {
        const backend = new ParakeetTestBackend();
        const decoder = await makeDecoder(backend);
        await decoder.resetState();
        await decoder.step(42);

        await decoder.resetState();
        await decoder.step(42);

        expect(backend.decoderHiddenSums[1]).toBe(0);
    });

    it('disposes the tensors already allocated when the workspace allocation fails', async () => {
        const backend = new ParakeetTestBackend();
        backend.failCreateTensorAt = 3;
        const setting = ParakeetTestAssets.setting();
        const contract = new ParakeetContractReader().read(
            await backend.loadProgram('/bundle/encoder.pte'),
            await backend.loadProgram('/bundle/decoder.pte'),
            await backend.loadProgram('/bundle/joint.pte'),
            setting,
        );

        expect(() => ParakeetDecoderWorkspace.allocate(backend, contract)).toThrow('tensor allocation failed');
        expect(backend.nbDisposedTensors).toBe(2);
    });

    it('refuses to step once disposed', async () => {
        const decoder = await makeDecoder(new ParakeetTestBackend());
        decoder.dispose();
        decoder.dispose();

        await expect(decoder.step(1)).rejects.toThrow(ExecuTorchException);
        await expect(decoder.step(1)).rejects.toThrow(/decoder is disposed/);
    });
});
