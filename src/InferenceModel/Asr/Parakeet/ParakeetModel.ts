import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchBackend, ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';
import { ParakeetContractReader } from './ParakeetContractReader';
import { ParakeetDecoder } from './ParakeetDecoder';
import { ParakeetEncoder } from './ParakeetEncoder';
import { ParakeetJoint } from './ParakeetJoint';
import { ExecuTorchProgramSet } from './Value/ExecuTorchProgramSet';
import { ParakeetLoadedModel } from './Value/ParakeetLoadedModel';
import type { ParakeetUltraSetting } from './Value/ParakeetUltraSetting';

/**
 * ParakeetModel - the loaded Parakeet bundle: the encoder, decoder step and
 * joint programs held behind their validated contract. It owns the
 * load/dispose lifecycle and composes the three machine operations; it runs
 * none itself.
 */
export class ParakeetModel {
    private loaded: ParakeetLoadedModel | null = null;

    public constructor(private readonly backend: ExecuTorchBackend) {}

    public async load(
        encoderPath: string,
        decoderPath: string,
        jointPath: string,
        setting: ParakeetUltraSetting,
    ): Promise<void> {
        if (this.loaded != null) {
            throw new ExecuTorchException('ParakeetModel already holds loaded programs');
        }
        const encoderProgram = await this.backend.loadProgram(encoderPath);
        let decoderProgram: ExecuTorchProgram;
        try {
            decoderProgram = await this.backend.loadProgram(decoderPath);
        } catch (error: unknown) {
            encoderProgram.dispose();
            throw error;
        }
        let jointProgram: ExecuTorchProgram;
        try {
            jointProgram = await this.backend.loadProgram(jointPath);
        } catch (error: unknown) {
            encoderProgram.dispose();
            decoderProgram.dispose();
            throw error;
        }
        this.loadPrograms(encoderProgram, decoderProgram, jointProgram, setting);
    }

    /** Adopts already-loaded programs, validates their contract and composes the
     * three operations, synchronously. A failure releases every program it took
     * ownership of. */
    public loadPrograms(
        encoderProgram: ExecuTorchProgram,
        decoderProgram: ExecuTorchProgram,
        jointProgram: ExecuTorchProgram,
        setting: ParakeetUltraSetting,
    ): void {
        if (this.loaded != null) {
            throw new ExecuTorchException('ParakeetModel already holds loaded programs');
        }
        let encoder: ParakeetEncoder | null = null;
        let decoder: ParakeetDecoder | null = null;
        let joint: ParakeetJoint | null = null;
        try {
            const contract = new ParakeetContractReader().read(
                encoderProgram,
                decoderProgram,
                jointProgram,
                setting,
            );
            encoder = ParakeetEncoder.create(this.backend, encoderProgram, contract);
            decoder = ParakeetDecoder.create(this.backend, decoderProgram, contract);
            joint = ParakeetJoint.create(this.backend, jointProgram, contract);
            this.loaded = new ParakeetLoadedModel(
                contract,
                decoder,
                encoder,
                joint,
                new ExecuTorchProgramSet(encoderProgram, decoderProgram, jointProgram),
                jointProgram.runtimeThreadCount ?? decoderProgram.runtimeThreadCount ?? encoderProgram.runtimeThreadCount,
            );
        } catch (error: unknown) {
            encoder?.dispose();
            decoder?.dispose();
            joint?.dispose();
            encoderProgram.dispose();
            decoderProgram.dispose();
            jointProgram.dispose();
            throw error;
        }
    }

    public dispose(): void {
        const loaded = this.loaded;
        this.loaded = null;
        if (loaded == null) {
            return;
        }
        loaded.encoder.dispose();
        loaded.decoder.dispose();
        loaded.joint.dispose();
        loaded.programSet.encoder.dispose();
        loaded.programSet.decoder.dispose();
        loaded.programSet.joint.dispose();
    }

    public getDecoder(): ParakeetDecoder {
        return this.requireLoaded().decoder;
    }

    public getEncoder(): ParakeetEncoder {
        return this.requireLoaded().encoder;
    }

    public getJoint(): ParakeetJoint {
        return this.requireLoaded().joint;
    }

    public getRuntimeThreadCount(): number | null {
        return this.loaded?.runtimeThreadCount ?? null;
    }

    private requireLoaded(): ParakeetLoadedModel {
        if (this.loaded == null) {
            throw new ExecuTorchException('ParakeetModel is not loaded: call load() first');
        }

        return this.loaded;
    }
}
