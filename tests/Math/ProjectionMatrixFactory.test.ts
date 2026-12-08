import { InvalidDimensionException, InvalidMasterKeyException } from '@/Exception';
import { ProjectionMatrix } from '../../src/Math/ProjectionMatrix';
import { ProjectionMatrixFactory } from '../../src/Math/ProjectionMatrixFactory';
import { Cryptography } from '../../src/Security/Cryptography';

const getCosineOf = (left: readonly number[], right: readonly number[]): number => {
    let dot = 0;
    let normSquaredLeft = 0;
    let normSquaredRight = 0;
    for (let index = 0; index < left.length; index += 1) {
        dot += left[index] * right[index];
        normSquaredLeft += left[index] * left[index];
        normSquaredRight += right[index] * right[index];
    }

    return dot / Math.sqrt(normSquaredLeft * normSquaredRight);
};

const normOf = (vector: readonly number[]): number => Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));

const randomUnitVector = (dimension: number): number[] => {
    const vector = Array.from({ length: dimension }, () => Math.random() * 2 - 1);
    const norm = normOf(vector);

    return vector.map((value) => value / norm);
};

const unitBasis = (dimension: number, index: number): number[] => {
    const vector = new Array<number>(dimension).fill(0);
    vector[index] = 1;

    return vector;
};

describe('ProjectionMatrixFactory', () => {
    let crypto: Cryptography;
    let factory: ProjectionMatrixFactory;
    let masterKey: string;

    beforeEach(() => {
        crypto = new Cryptography();
        masterKey = crypto.keyFromPassword('test-key-12345', crypto.salt('test', 'projection'));
        factory = new ProjectionMatrixFactory(crypto, 'biocode_projection');
    });

    describe('determinism', () => {
        it('builds the same rotation for the same key', () => {
            const vector = randomUnitVector(512);
            const first = factory.create(masterKey).rotate(vector);
            const second = factory.create(masterKey).rotate(vector);

            expect(second).toEqual(first);
        });

        it('builds a different rotation for a different key', () => {
            const otherKey = crypto.keyFromPassword('other-key', crypto.salt('test', 'projection'));
            const vector = randomUnitVector(512);

            expect(factory.create(otherKey).rotate(vector)).not.toEqual(factory.create(masterKey).rotate(vector));
        });

        it('builds a different rotation for a different salt', () => {
            const saltedFactory = new ProjectionMatrixFactory(crypto, 'different-salt');
            const vector = randomUnitVector(512);

            expect(saltedFactory.create(masterKey).rotate(vector)).not.toEqual(factory.create(masterKey).rotate(vector));
        });

        it('defaults its salt to biocode_projection', () => {
            const explicit = new ProjectionMatrixFactory(crypto, 'biocode_projection');
            const vector = randomUnitVector(512);

            expect(new ProjectionMatrixFactory(crypto).create(masterKey).rotate(vector)).toEqual(
                explicit.create(masterKey).rotate(vector),
            );
        });
    });

    describe('orthogonality', () => {
        it('maps distinct basis vectors to orthogonal images', () => {
            const rotation = factory.create(masterKey, 512);
            const nbBasis = 16;
            const images = Array.from({ length: nbBasis }, (_, index) => rotation.rotate(unitBasis(512, index)));

            for (let left = 0; left < nbBasis; left += 1) {
                expect(normOf(images[left])).toBeCloseTo(1, 12);
                for (let right = left + 1; right < nbBasis; right += 1) {
                    expect(Math.abs(getCosineOf(images[left], images[right]))).toBeLessThanOrEqual(1e-6);
                }
            }
        });

        it('preserves the cosine of two vectors through the rotation', () => {
            const rotation = factory.create(masterKey, 512);
            const left = randomUnitVector(512);
            const right = randomUnitVector(512);

            const before = getCosineOf(left, right);
            const after = getCosineOf(rotation.rotate(left), rotation.rotate(right));

            expect(Math.abs(after - before)).toBeLessThanOrEqual(1e-6);
        });

        it('hands back a unit-length vector at the embedding dimension', () => {
            const rotation = factory.create(masterKey);
            const rotated = rotation.rotate(randomUnitVector(512));

            expect(rotation.dimension).toBe(512);
            expect(rotated).toHaveLength(512);
            expect(normOf(rotated)).toBeCloseTo(1, 12);
        });

        it('changes the vector (the rotation is not the identity)', () => {
            const rotation = factory.create(masterKey, 512);
            const vector = randomUnitVector(512);

            expect(rotation.rotate(vector)).not.toEqual(vector);
        });
    });

    describe('exceptions', () => {
        it.each([null, undefined, ''])('rejects the master key %p', (key) => {
            expect(() => factory.create(key, 512)).toThrow(InvalidMasterKeyException);
        });

        it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 3, 100, Number.MAX_SAFE_INTEGER])(
            'rejects the dimension %p',
            (dimension) => {
                expect(() => factory.create(masterKey, dimension)).toThrow(InvalidDimensionException);
            },
        );

        it('rejects a dimension beyond the ceiling', () => {
            expect(() => factory.create(masterKey, ProjectionMatrixFactory.MAX_DIMENSION * 2)).toThrow(
                InvalidDimensionException,
            );
        });

        it('propagates crypto engine failures', () => {
            const failingCrypto = {
                generateDeterministicBytes: () => {
                    throw new Error('Crypto failed');
                },
            } as unknown as Cryptography;
            const failingFactory = new ProjectionMatrixFactory(failingCrypto);

            expect(() => failingFactory.create(masterKey, 512)).toThrow('Crypto failed');
        });
    });

    describe('ProjectionMatrix', () => {
        it('accepts power-of-two dimensions down to the unit transform', () => {
            for (const dimension of [1, 2, 4, 512]) {
                const rotation = factory.create(masterKey, dimension);
                expect(rotation.rotate(unitBasis(dimension, 0))).toHaveLength(dimension);
            }
        });

        it('rejects a vector whose dimension differs from the rotation', () => {
            const rotation = factory.create(masterKey, 8);

            expect(() => rotation.rotate([1, 0, 0])).toThrow(InvalidDimensionException);
        });
    });
});
