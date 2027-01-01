import {
    ExecuTorchDimension,
    ExecuTorchDimensionKind,
    ExecuTorchParameter,
    ExecuTorchProgram,
    ExecuTorchProgramSchemaCollection,
} from '@/InferenceModel/ExecuTorch';
import { ParakeetContractReader, ParakeetModelContract } from '@/InferenceModel/Asr';
import type { ExecuTorchDType } from '@/InferenceModel/ExecuTorch';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';

const tensor = (dtype: ExecuTorchDType, ...sizes: number[]): ExecuTorchParameter =>
    ExecuTorchParameter.tensor(
        dtype,
        sizes.map((size) => ExecuTorchDimension.constant(size)),
    );

const program = (
    path: string,
    inputs: readonly ExecuTorchParameter[],
    outputs: readonly ExecuTorchParameter[],
): ExecuTorchProgram =>
    new ExecuTorchProgram(
        path,
        new ExecuTorchProgramSchemaCollection(
            new Map([[ParakeetModelContract.FORWARD_METHOD, inputs]]),
            new Map([[ParakeetModelContract.FORWARD_METHOD, outputs]]),
        ),
        new Map(),
        null,
        () => undefined,
        () => undefined,
    );

class ContractPrograms {
    public encoderInputDtype: ExecuTorchDType = 'float32';
    public encoderOutputShape: readonly number[] = [1, 350, 640];
    public encoderInputDimension: ExecuTorchDimension = ExecuTorchDimension.constant(2800);
    public decoderInputDtype: ExecuTorchDType = 'int64';
    public includeForward = true;
    public encoderInputs: readonly ExecuTorchParameter[] | null = null;

    public encoder(): ExecuTorchProgram {
        if (!this.includeForward) {
            return new ExecuTorchProgram(
                '/encoder.pte',
                new ExecuTorchProgramSchemaCollection(new Map(), new Map()),
                new Map(),
                null,
                () => undefined,
                () => undefined,
            );
        }
        const inputs =
            this.encoderInputs ??
            [
                ExecuTorchParameter.tensor(this.encoderInputDtype, [
                    ExecuTorchDimension.constant(1),
                    this.encoderInputDimension,
                    ExecuTorchDimension.constant(128),
                ]),
            ];

        return program(
            '/encoder.pte',
            inputs,
            [tensor('float32', ...this.encoderOutputShape)],
        );
    }

    public decoder(): ExecuTorchProgram {
        return program(
            '/decoder.pte',
            [
                tensor(this.decoderInputDtype, 1, 1),
                tensor('float32', 2, 1, 640),
                tensor('float32', 2, 1, 640),
            ],
            [tensor('float32', 1, 1, 640), tensor('float32', 2, 1, 640), tensor('float32', 2, 1, 640)],
        );
    }

    public joint(): ExecuTorchProgram {
        return program(
            '/joint.pte',
            [tensor('float32', 1, 1, 640), tensor('float32', 1, 1, 640)],
            [tensor('float32', 1, 1, 8198)],
        );
    }

    public read(): ParakeetModelContract {
        return new ParakeetContractReader().read(
            this.encoder(),
            this.decoder(),
            this.joint(),
            ParakeetTestAssets.setting(),
        );
    }
}

describe(ParakeetContractReader, () => {
    it('reads the validated tensor shapes of the three programs', () => {
        const contract = new ContractPrograms().read();

        expect(contract.encoderInputShape).toEqual([1, 2800, 128]);
        expect(contract.encoderOutputShape).toEqual([1, 350, 640]);
        expect(contract.hiddenStateShape).toEqual([2, 1, 640]);
        expect(contract.predictionShape).toEqual([1, 1, 640]);
        expect(contract.jointOutputShape).toEqual([1, 1, 8198]);
    });

    it('refuses a program declaring no forward method', () => {
        const programs = new ContractPrograms();
        programs.includeForward = false;

        expect(() => programs.read()).toThrow(/declares no method 'forward'/);
    });

    it('refuses a non-tensor parameter', () => {
        const programs = new ContractPrograms();
        programs.encoderInputs = [ExecuTorchParameter.scalar('Int')];

        expect(() => programs.read()).toThrow(/is not a tensor/);
    });

    it('refuses a missing parameter index', () => {
        const programs = new ContractPrograms();
        programs.decoderInputDtype = 'int64';
        const decoder = program('/decoder.pte', [tensor('int64', 1, 1)], [tensor('float32', 1, 1, 640)]);

        expect(() =>
            new ParakeetContractReader().read(programs.encoder(), decoder, programs.joint(), ParakeetTestAssets.setting()),
        ).toThrow(/is not a tensor/);
    });

    it('refuses a tensor with the wrong dtype', () => {
        const programs = new ContractPrograms();
        programs.encoderInputDtype = 'int32';

        expect(() => programs.read()).toThrow(/must be float32/);
    });

    it('refuses a tensor with the wrong shape', () => {
        const programs = new ContractPrograms();
        programs.encoderOutputShape = [1, 350, 641];

        expect(() => programs.read()).toThrow(/must be shaped \[1, 350, 640\]/);
    });

    it('refuses a tensor with a non-constant dimension', () => {
        const programs = new ContractPrograms();
        programs.encoderInputDimension = ExecuTorchDimension.dynamic(ExecuTorchDimensionKind.Range);

        expect(() => programs.read()).toThrow(/declares a non-constant dimension/);
    });

    it('refuses a decoder token tensor that is not int64', () => {
        const programs = new ContractPrograms();
        programs.decoderInputDtype = 'float32';

        expect(() => programs.read()).toThrow(/must be int64/);
    });
});
