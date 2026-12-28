import { InvalidDimensionException } from '@/Exception';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';

describe('Float32VectorCodec', () => {
    it('round-trips a vector exactly', () => {
        const vector = new Float32Array([0.25, -0.5, 0.75, -1]);

        const decoded = Float32VectorCodec.decode(Float32VectorCodec.encode(vector));

        expect(Array.from(decoded)).toEqual(Array.from(vector));
    });

    it('round-trips an empty vector', () => {
        expect(Float32VectorCodec.decode(Float32VectorCodec.encode(new Float32Array(0)))).toHaveLength(0);
    });

    it('encodes float32 values in little-endian order', () => {
        const bytes = Float32VectorCodec.encode(Float32Array.of(1));

        expect(Array.from(bytes)).toEqual([0x00, 0x00, 0x80, 0x3f]);
    });

    it('reads little-endian bytes back into the exact value', () => {
        const bytes = Uint8Array.from([0x00, 0x00, 0x80, 0x3f, 0x00, 0x00, 0x00, 0xc0]);

        expect(Array.from(Float32VectorCodec.decode(bytes))).toEqual([1, -2]);
    });

    it('rejects a blob whose byte length is not a multiple of four', () => {
        expect(() => Float32VectorCodec.decode(Uint8Array.from([0, 0, 0]))).toThrow(InvalidDimensionException);
    });

    it('decodes a subarray view without reading outside its bounds', () => {
        const backing = Float32VectorCodec.encode(Float32Array.of(0, 2, 0));
        const slice = backing.subarray(4, 8);

        expect(Array.from(Float32VectorCodec.decode(slice))).toEqual([2]);
    });
});
