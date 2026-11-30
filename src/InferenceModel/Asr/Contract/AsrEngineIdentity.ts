/**
 * AsrEngineIdentity - identity of the deployed model bundle an engine runs,
 * stamped into each persisted transcription.
 */

import type { ModelConfig } from '@/Api';
import { Container } from '@/Core/Container';
import { Cryptography } from '@/Security';

export class AsrEngineIdentity {
    public constructor(
        public readonly name: string,
        public readonly version: string,
        /** Trace-only combined checksum of the declared bundle files (sha256 of the sorted per-file digests); '' when the engine is built outside the catalogue (bench engines). */
        public readonly bundleChecksum: string = '',
    ) {}

    /** The catalogue-built identity: the checksum covers every declared file,
        order-independently — a new digest, an added or removed file changes it. */
    public static fromConfig(config: ModelConfig): AsrEngineIdentity {
        const digests = config.files.map((file) => file.hash).sort();
        const bundleChecksum = Container.get(Cryptography).hash(digests.join('\n'));

        return new AsrEngineIdentity(config.id, config.version, bundleChecksum);
    }

    /** The single-string invalidation key of the bundle: name@version. */
    public getNameAndVersion(): string {
        return `${this.name}@${this.version}`;
    }
}
