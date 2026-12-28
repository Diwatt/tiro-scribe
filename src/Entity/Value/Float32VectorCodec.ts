import { InvalidDimensionException } from '@/Exception';

/**
 * Float32VectorCodec - the pure little-endian float32 codec between a
 * Float32Array vector and the BLOB bytes persisted in TranscriptChunk.embedding.
 * Every supported platform (ARM64 iOS/Android, dev x64/ARM64) is little-endian,
 * so the typed-array byte views are the persisted bytes themselves.
 */
export class Float32VectorCodec {
    public static readonly BYTES_PER_VALUE = Float32Array.BYTES_PER_ELEMENT;

    public static encode(vector: Float32Array): Uint8Array {
        return new Uint8Array(vector.buffer.slice(vector.byteOffset, vector.byteOffset + vector.byteLength));
    }

    public static decode(bytes: Uint8Array): Float32Array {
        if (bytes.byteLength % Float32VectorCodec.BYTES_PER_VALUE !== 0) {
            throw new InvalidDimensionException(
                `A float32 vector blob must be a multiple of 4 bytes, got ${bytes.byteLength}`,
            );
        }

        return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    }
}
