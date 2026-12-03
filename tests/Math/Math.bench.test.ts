/**
 * Projection pipeline benchmark - indicative budget only: guards against
 * gross regressions of the master-key rotation, not a SLA.
 */

import { ProjectionMatrixFactory } from '../../src/Math/ProjectionMatrixFactory';
import { Cryptography } from '../../src/Security/Cryptography';

jest.setTimeout(30_000);

describe('Projection pipeline benchmark (indicative)', () => {
    let crypto: Cryptography;
    let projectionFactory: ProjectionMatrixFactory;
    let masterKey: string;

    beforeEach(() => {
        crypto = new Cryptography();
        masterKey = crypto.keyFromPassword('integration-test-key', crypto.salt('test', 'integration'));
        projectionFactory = new ProjectionMatrixFactory(crypto, 'test-integration-salt');
    });

    it('builds the rotation and rotates a 512-d embedding within the indicative budget', () => {
        const vector = Array.from({ length: 512 }, (_, index) => Math.sin(index * 0.1) * 0.5);

        const start = performance.now();
        const rotation = projectionFactory.create(masterKey, 512);
        const rotated = rotation.rotate(vector);
        const duration = performance.now() - start;

        expect(rotated).toHaveLength(512);
        // Indicative bound (wide on purpose so slow CI never flakes).
        expect(duration).toBeLessThan(15_000);
    });
});
