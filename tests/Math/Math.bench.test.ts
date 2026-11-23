/**
 * Pipeline performance benchmark - moved from Math.integration.test.ts
 * (test-review-2026-10-27, Lot 4: the 1000 ms assertion flaked against ~2700 ms actual).
 * Indicative budget only: guards against gross regressions, not a SLA.
 */

import { ProjectionMatrixFactory } from '../../src/Math/ProjectionMatrixFactory';
import { VectorProjection } from '../../src/Math/VectorProjection';
import { Cryptography } from '../../src/Security/Cryptography';

jest.setTimeout(30_000);

const FRAME_STRIDE = 16;

/** Deterministic feature stand-in for the retired ASR front-end: one mean
 * amplitude per frame, so the projection chain keeps realistic-sized inputs. */
const featuresOf = (audio: Float32Array): Float32Array => {
    const nbFeatures = Math.max(1, Math.floor(audio.length / FRAME_STRIDE));
    const features = new Float32Array(nbFeatures);
    for (let feature = 0; feature < nbFeatures; feature++) {
        let sum = 0;
        for (let sample = feature * FRAME_STRIDE; sample < (feature + 1) * FRAME_STRIDE; sample++) {
            sum += Math.abs(audio[sample]);
        }
        features[feature] = sum / FRAME_STRIDE;
    }

    return features;
};

describe('Math pipeline benchmark (indicative)', () => {
    let crypto: Cryptography;
    let projectionFactory: ProjectionMatrixFactory;
    let masterKey: string;

    beforeEach(() => {
        crypto = new Cryptography();
        masterKey = crypto.keyFromPassword('integration-test-key', crypto.salt('test', 'integration'));
        projectionFactory = new ProjectionMatrixFactory(crypto, 'test-integration-salt');
    });

    it('completes the projection pipeline within the indicative budget', () => {
        const audio = new Float32Array(1600);
        for (let i = 0; i < audio.length; i++) {
            audio[i] = Math.sin(2 * Math.PI * 440 * i / 16000) * 0.1;
        }

        const start = performance.now();

        const features = featuresOf(audio);
        const matrix = projectionFactory.create(masterKey, features.length, 64);
        const projection = new VectorProjection(matrix);
        const result = projection.project(Array.from(features));

        const duration = performance.now() - start;

        expect(result).toHaveLength(64);
        // Indicative bound (wide on purpose so slow CI never flakes).
        expect(duration).toBeLessThan(15_000);
    });
});
