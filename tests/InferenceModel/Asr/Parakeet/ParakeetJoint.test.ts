import { ExecuTorchException } from '@/Exception';
import { ParakeetContractReader, ParakeetJoint, ParakeetModel } from '@/InferenceModel/Asr';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';
import { ParakeetTestBackend, ParakeetTestEmission } from '../../../helpers/ParakeetTestBackend';

const makeJoint = async (backend: ParakeetTestBackend): Promise<ParakeetJoint> => {
    const model = new ParakeetModel(backend);
    await model.load('/bundle/encoder.pte', '/bundle/decoder.pte', '/bundle/joint.pte', ParakeetTestAssets.setting());

    return model.getJoint();
};

const prediction = (): Float32Array => new Float32Array(ParakeetTestBackend.HIDDEN_SIZE);

describe(ParakeetJoint, () => {
    it('scores one prediction and one encoder frame into the TDT logits', async () => {
        const backend = new ParakeetTestBackend();
        backend.emissions = [new ParakeetTestEmission(100, 2)];
        const joint = await makeJoint(backend);

        const logits = await joint.score(prediction(), prediction());

        expect(backend.nbJointCalls).toBe(1);
        expect(logits.length).toBe(ParakeetTestBackend.LOGITS_SIZE);
        expect(logits[100]).toBe(2);
        expect(logits[ParakeetTestBackend.VOCAB_SIZE + 2]).toBe(2);
        expect(logits[0]).toBe(-1);
    });

    it('refuses a prediction with the wrong value count', async () => {
        const joint = await makeJoint(new ParakeetTestBackend());

        await expect(joint.score(new Float32Array(10), prediction())).rejects.toThrow(ExecuTorchException);
        await expect(joint.score(new Float32Array(10), prediction())).rejects.toThrow(
            /expects a 1x1x640 prediction state/,
        );
    });

    it('refuses an encoder frame with the wrong value count', async () => {
        const joint = await makeJoint(new ParakeetTestBackend());

        await expect(joint.score(prediction(), new Float32Array(10))).rejects.toThrow(
            /expects a 1x1x640 encoder frame/,
        );
    });

    it('disposes the allocated joint tensors when an allocation fails', async () => {
        const backend = new ParakeetTestBackend();
        backend.failCreateTensorAt = 2;
        const setting = ParakeetTestAssets.setting();
        const jointProgram = await backend.loadProgram('/bundle/joint.pte');
        const contract = new ParakeetContractReader().read(
            await backend.loadProgram('/bundle/encoder.pte'),
            await backend.loadProgram('/bundle/decoder.pte'),
            jointProgram,
            setting,
        );

        expect(() => ParakeetJoint.create(backend, jointProgram, contract)).toThrow('tensor allocation failed');
        expect(backend.nbDisposedTensors).toBe(1);
    });

    it('refuses to score once disposed', async () => {
        const joint = await makeJoint(new ParakeetTestBackend());
        joint.dispose();
        joint.dispose();

        await expect(joint.score(prediction(), prediction())).rejects.toThrow(/joint is disposed/);
    });
});
