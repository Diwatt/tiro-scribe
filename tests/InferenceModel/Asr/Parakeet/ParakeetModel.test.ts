import { ExecuTorchException } from '@/Exception';
import { ExecuTorchProgram, ExecuTorchProgramSchemaCollection } from '@/InferenceModel/ExecuTorch';
import { ParakeetModel } from '@/InferenceModel/Asr';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';
import { ParakeetTestBackend } from '../../../helpers/ParakeetTestBackend';

const ENCODER_PATH = '/bundle/encoder.pte';
const DECODER_PATH = '/bundle/decoder.pte';
const JOINT_PATH = '/bundle/joint.pte';

const loadModel = async (backend: ParakeetTestBackend): Promise<ParakeetModel> => {
    const model = new ParakeetModel(backend);
    await model.load(ENCODER_PATH, DECODER_PATH, JOINT_PATH, ParakeetTestAssets.setting());

    return model;
};

describe(ParakeetModel, () => {
    it('refuses encoder, decoder and joint before any load', () => {
        const model = new ParakeetModel(new ParakeetTestBackend());

        expect(() => model.getEncoder()).toThrow(ExecuTorchException);
        expect(() => model.getDecoder()).toThrow(ExecuTorchException);
        expect(() => model.getJoint()).toThrow(ExecuTorchException);
    });

    it('reports no runtime thread count before any load', () => {
        expect(new ParakeetModel(new ParakeetTestBackend()).getRuntimeThreadCount()).toBeNull();
    });

    it('reports the runtime thread count the loaded programs declare', async () => {
        const backend = new ParakeetTestBackend();
        backend.runtimeThreadCount = 6;

        const model = await loadModel(backend);

        expect(model.getRuntimeThreadCount()).toBe(6);
    });

    it('loads the three programs behind the validated contract', async () => {
        const model = await loadModel(new ParakeetTestBackend());

        expect(model.getEncoder()).toBeDefined();
        expect(model.getDecoder()).toBeDefined();
        expect(model.getJoint()).toBeDefined();
    });

    it('refuses a second load while programs are held', async () => {
        const model = await loadModel(new ParakeetTestBackend());

        await expect(
            model.load(ENCODER_PATH, DECODER_PATH, JOINT_PATH, ParakeetTestAssets.setting()),
        ).rejects.toThrow(ExecuTorchException);
    });

    it('releases the encoder program when the decoder program fails to load', async () => {
        const backend = new ParakeetTestBackend();
        backend.failLoadAt = 'decoder';
        const model = new ParakeetModel(backend);

        await expect(
            model.load(ENCODER_PATH, DECODER_PATH, JOINT_PATH, ParakeetTestAssets.setting()),
        ).rejects.toThrow('decoder load failed');

        expect(backend.nbDisposedPrograms).toBe(1);
        expect(() => model.getEncoder()).toThrow(ExecuTorchException);
    });

    it('releases the encoder and decoder programs when the joint program fails to load', async () => {
        const backend = new ParakeetTestBackend();
        backend.failLoadAt = 'joint';
        const model = new ParakeetModel(backend);

        await expect(
            model.load(ENCODER_PATH, DECODER_PATH, JOINT_PATH, ParakeetTestAssets.setting()),
        ).rejects.toThrow('joint load failed');

        expect(backend.nbDisposedPrograms).toBe(2);
    });

    it('releases every program when a tensor allocation fails during composition', async () => {
        const backend = new ParakeetTestBackend();
        backend.failCreateTensorAt = 2;
        const model = new ParakeetModel(backend);

        await expect(
            model.load(ENCODER_PATH, DECODER_PATH, JOINT_PATH, ParakeetTestAssets.setting()),
        ).rejects.toThrow('tensor allocation failed');

        expect(backend.nbDisposedTensors).toBe(1);
        expect(backend.nbDisposedPrograms).toBe(3);
        expect(() => model.getEncoder()).toThrow(ExecuTorchException);
    });

    it('releases the programs it adopted when the contract validation fails', () => {
        const backend = new ParakeetTestBackend();
        const model = new ParakeetModel(backend);
        const invalidProgram = new ExecuTorchProgram(
            '/invalid.pte',
            new ExecuTorchProgramSchemaCollection(new Map(), new Map()),
            new Map(),
            null,
            () => undefined,
            () => {
                backend.nbDisposedPrograms += 1;
            },
        );

        expect(() =>
            model.loadPrograms(invalidProgram, invalidProgram, invalidProgram, ParakeetTestAssets.setting()),
        ).toThrow(/declares no method 'forward'/);
        expect(backend.nbDisposedPrograms).toBe(3);
    });

    it('refuses a second loadPrograms while programs are held', async () => {
        const backend = new ParakeetTestBackend();
        const model = await loadModel(backend);

        expect(() =>
            model.loadPrograms(
                new ExecuTorchProgram(
                    '/a.pte',
                    new ExecuTorchProgramSchemaCollection(new Map(), new Map()),
                    new Map(),
                    null,
                    () => undefined,
                    () => undefined,
                ),
                new ExecuTorchProgram(
                    '/b.pte',
                    new ExecuTorchProgramSchemaCollection(new Map(), new Map()),
                    new Map(),
                    null,
                    () => undefined,
                    () => undefined,
                ),
                new ExecuTorchProgram(
                    '/c.pte',
                    new ExecuTorchProgramSchemaCollection(new Map(), new Map()),
                    new Map(),
                    null,
                    () => undefined,
                    () => undefined,
                ),
                ParakeetTestAssets.setting(),
            ),
        ).toThrow(ExecuTorchException);
        expect(model.getEncoder()).toBeDefined();
    });

    it('disposes every program once and loads again afterwards', async () => {
        const backend = new ParakeetTestBackend();
        const model = await loadModel(backend);

        model.dispose();
        model.dispose();

        expect(backend.nbDisposedPrograms).toBe(3);
        expect(backend.nbDisposedTensors).toBe(11);
        expect(model.getRuntimeThreadCount()).toBeNull();
        await model.load(ENCODER_PATH, DECODER_PATH, JOINT_PATH, ParakeetTestAssets.setting());
        expect(model.getEncoder()).toBeDefined();
    });
});
