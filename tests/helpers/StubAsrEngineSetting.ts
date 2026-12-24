import type { AsrEngineSetting } from '@/InferenceModel/Asr/AsrEngineSetting';
import { AsrEngineKind } from '@/InferenceModel/Asr/Contract/AsrEngineKind';

/** Test double of AsrEngineSetting: answers one engine kind, mutable per test. */
export class StubAsrEngineSetting {
    public constructor(private kind: AsrEngineKind = AsrEngineKind.Whisper) {}

    public asAsrEngineSetting(): AsrEngineSetting {
        return this as unknown as AsrEngineSetting;
    }

    public getKind(): AsrEngineKind {
        return this.kind;
    }

    public setKind(kind: AsrEngineKind): void {
        this.kind = kind;
    }
}
