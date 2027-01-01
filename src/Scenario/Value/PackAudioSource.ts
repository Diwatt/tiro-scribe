import type { AudioFileEncryptor } from '../AudioFileEncryptor';
import type { PackLocation } from '../PackLocation';

/** PackAudioSource - where a session recording is read from and the encryptor that seals it into the vault. */
export class PackAudioSource {
    public constructor(
        public readonly packLocation: PackLocation,
        public readonly audioFileEncryptor: AudioFileEncryptor,
    ) {}
}
