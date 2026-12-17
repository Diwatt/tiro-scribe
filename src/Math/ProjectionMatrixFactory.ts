import { AppConfig } from '@/Core/AppConfig';
import { Container } from '@/Core/Container';
import { InvalidDimensionException, InvalidMasterKeyException } from '../Exception';
import { Cryptography } from '../Security/Cryptography';
import { ProjectionMatrix } from './ProjectionMatrix';

/**
 * ProjectionMatrixFactory - derives the therapist's orthogonal rotation from
 * the projection key: one deterministic sign per transform input, drawn from the
 * cryptography PRF. The matrix itself never persists - it is rebuilt from the
 * key whenever a patient centroid must be rotated into its biocode.
 */
export class ProjectionMatrixFactory {
    /** Upper bound for the dimension: beyond it, byte generation would exhaust memory. */
    public static readonly MAX_DIMENSION = 4096;
    public static readonly DEFAULT_DIMENSION = 512;
    private static readonly BYTES_PER_SIGN = 4;

    public constructor(
        private readonly crypto: Cryptography,
        private readonly projectionSalt: string = 'biocode_projection',
    ) {}

    /**
     * Creates the rotation of the given dimension from a projection key: strict
     * orthogonality by construction (sign-flipped Walsh-Hadamard transform),
     * deterministic in the key and the salt.
     */
    public create(
        projectionKey: string | null | undefined,
        dimension: number = ProjectionMatrixFactory.DEFAULT_DIMENSION,
    ): ProjectionMatrix {
        if (!projectionKey) {
            throw new InvalidMasterKeyException('Projection key must be a non-empty string');
        }
        if (!ProjectionMatrix.isPowerOfTwo(dimension)) {
            throw new InvalidDimensionException(`Projection dimension must be a power of two, got ${dimension}`);
        }
        if (dimension > ProjectionMatrixFactory.MAX_DIMENSION) {
            throw new InvalidDimensionException(
                `Projection dimension must not exceed ${ProjectionMatrixFactory.MAX_DIMENSION}, got ${dimension}`,
            );
        }

        return new ProjectionMatrix(this.generateSigns(projectionKey, dimension));
    }

    /** One deterministic sign (+1 / -1) per transform input, from the PRF stream. */
    private generateSigns(projectionKey: string, dimension: number): Float32Array {
        const byteLength = dimension * ProjectionMatrixFactory.BYTES_PER_SIGN;
        const randomBytes = this.crypto.generateDeterministicBytes(projectionKey, this.projectionSalt, byteLength);

        const signs = new Float32Array(dimension);
        for (let index = 0; index < dimension; index += 1) {
            signs[index] = randomBytes.readInt32LE(index * ProjectionMatrixFactory.BYTES_PER_SIGN) >= 0 ? 1 : -1;
        }

        return signs;
    }
}

Container.register(ProjectionMatrixFactory, () => {
    const appConfig = Container.get(AppConfig);

    return new ProjectionMatrixFactory(new Cryptography(), appConfig.projectionSalt);
});
