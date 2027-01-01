import type { TokenGenerationReport } from './Value/TokenGenerationReport';

/**
 * AsrTranscriptionReport - measurements of one transcribe call, for the
 * pipeline timings and the WER debugging: program call counts, the generation
 * outcome and the wall time split.
 */
export class AsrTranscriptionReport {
    public constructor(
        public readonly nbEncodes: number,
        public readonly generation: TokenGenerationReport,
        public readonly encodeMs: number,
        public readonly decodeMs: number,
        public readonly wallMs: number,
    ) {}
}
