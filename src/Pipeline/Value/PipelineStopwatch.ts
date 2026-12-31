/** The phases one pull-pipeline run measures: the enum values are the keys
 * the logs and the benches report. */
export enum PipelinePhase {
    Asr = 'asr',
    Convert = 'convert',
    Cut = 'cut',
    Decrypt = 'decrypt',
    Vad = 'vad',
}

/**
 * PipelineStopwatch - cumulative wall-clock cost of the pull-pipeline phases
 * across one run: native chunk decryption, PCM conversion, per-segment VAD,
 * speech cutting and ASR. It owns the timing math: a caller measures with
 * Date.now() and hands the duration over, and the decrypt remainder (pull
 * wall time minus the measured JS phases) is attributed by the class.
 */
export class PipelineStopwatch {
    private readonly durationMsByPhase: Map<PipelinePhase, number> = new Map();

    public add(phase: PipelinePhase, durationMs: number): void {
        this.durationMsByPhase.set(phase, (this.durationMsByPhase.get(phase) ?? 0) + durationMs);
    }

    /** The pull-loop wall time whose measured JS phases are subtracted: the
     * remainder is the native decrypt, the bridge and the reader close. */
    public attributeRemainderToDecrypt(pullStartedAtMs: number, phasesMsAtStart: number): void {
        this.add(PipelinePhase.Decrypt, Date.now() - pullStartedAtMs - (this.getPhasesMs() - phasesMsAtStart));
    }

    public getMs(phase: PipelinePhase): number {
        return this.durationMsByPhase.get(phase) ?? 0;
    }

    public getPhasesMs(): number {
        return (
            this.getMs(PipelinePhase.Asr) +
            this.getMs(PipelinePhase.Convert) +
            this.getMs(PipelinePhase.Cut) +
            this.getMs(PipelinePhase.Vad)
        );
    }

    public getTotalMs(): number {
        return this.getPhasesMs() + this.getMs(PipelinePhase.Decrypt);
    }
}
