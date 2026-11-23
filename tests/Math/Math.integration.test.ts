/**
 * Math Module Integration Tests - ZOMBIE Methodology
 *
 * Tests interactions between VectorProjection, a deterministic feature
 * extractor and ProjectionMatrixFactory
 *
 * Z - Zero: Test zero/empty inputs and edge cases
 * O - One: Test single element/minimal inputs
 * M - Many: Test with multiple elements and typical cases
 * B - Boundaries: Test boundary conditions and limits
 * I - Interfaces: Test public API and contract compliance
 * E - Exceptions: Test error handling and edge cases
 */

import { VectorProjection } from '../../src/Math/VectorProjection';
import { ProjectionMatrixFactory } from '../../src/Math/ProjectionMatrixFactory';
import { Cryptography } from '../../src/Security/Cryptography';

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

describe('Math Module Integration - ZOMBIE Tests', () => {
    let crypto: Cryptography;
    let projectionFactory: ProjectionMatrixFactory;
    let masterKey: string;

    beforeEach(() => {
        crypto = new Cryptography();
        masterKey = crypto.keyFromPassword('integration-test-key', crypto.salt('test', 'integration'));
        projectionFactory = new ProjectionMatrixFactory(crypto, 'test-integration-salt');
    });

    describe('Z - Zero Tests', () => {
        it('should throw for zero-dimensional projection (orthonormalize requires non-empty matrix)', () => {
            expect(() => projectionFactory.create(masterKey, 0, 0)).toThrow();
        });

        it('should handle zero audio values projection', () => {
            const matrix = projectionFactory.create(masterKey, 80, 40);
            const projection = new VectorProjection(matrix);
            const zeroValues = new Float32Array(0);
            expect(() => projection.project(Array.from(zeroValues))).toThrow();
        });

        it('should handle silent audio through full pipeline', () => {
            const silentAudio = new Float32Array(1600).fill(0);
            const features = featuresOf(silentAudio);
            const matrix = projectionFactory.create(masterKey, features.length, 10);
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(features));
            expect(result).toHaveLength(10);
            result.forEach(val => expect(Number.isFinite(val)).toBe(true));
        });
    });

    describe('O - One Tests', () => {
        it('should handle single dimensional projection', () => {
            const audio = new Float32Array(800).fill(0.1);
            const features = featuresOf(audio);
            const matrix = projectionFactory.create(masterKey, features.length, 1);
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(features));
            expect(result).toHaveLength(1);
        });
    });

    describe('M - Many Tests', () => {
        it('should handle different projection dimensions with same audio', () => {
            const audio = new Float32Array(1600);
            for (let i = 0; i < audio.length; i++) {
                audio[i] = Math.sin(2 * Math.PI * 440 * i / 16000) * 0.1;
            }

            const features = featuresOf(audio);
            const dimensions = [1, 5, 10]; // Reduced dimensions for performance

            const results = dimensions.map(dim => {
                const matrix = projectionFactory.create(masterKey, features.length, dim);
                const projection = new VectorProjection(matrix);
                return projection.project(Array.from(features));
            });

            dimensions.forEach((dim, i) => {
                expect(results[i]).toHaveLength(dim);
            });
        });

        it('should handle multiple keys with same audio', () => {
            const audio = new Float32Array(1600).fill(0.1);
            const features = featuresOf(audio);

            const keys = [
                crypto.keyFromPassword('key1', crypto.salt('test', 'projection')),
                crypto.keyFromPassword('key2', crypto.salt('test', 'projection')),
                crypto.keyFromPassword('key3', crypto.salt('test', 'projection'))
            ];

            const results = keys.map(key => {
                const matrix = projectionFactory.create(key, features.length, 20);
                const projection = new VectorProjection(matrix);
                return projection.project(Array.from(features));
            });

            results.forEach(result => {
                expect(result).toHaveLength(20);
            });

            // Different keys should produce different results
            expect(results[0]).not.toEqual(results[1]);
            expect(results[1]).not.toEqual(results[2]);
            expect(results[0]).not.toEqual(results[2]);
        });

        it('should handle complex audio through full pipeline', () => {
            const complexAudio = new Float32Array(1600); // Reduced length for performance
            for (let i = 0; i < complexAudio.length; i++) {
                const t = i / 16000;
                complexAudio[i] = (
                    Math.sin(2 * Math.PI * 440 * t) * 0.3 +  // 440Hz
                    Math.sin(2 * Math.PI * 880 * t) * 0.2 +  // 880Hz
                    Math.sin(2 * Math.PI * 1320 * t) * 0.1 + // 1320Hz
                    (Math.random() - 0.5) * 0.05              // Noise
                );
            }

            const features = featuresOf(complexAudio);
            const matrix = projectionFactory.create(masterKey, features.length, 10); // Reduced dimension
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(features));

            expect(result).toHaveLength(10);
            result.forEach(val => {
                expect(Number.isFinite(val)).toBe(true);
                expect(Math.abs(val)).toBeLessThan(1000); // Reasonable magnitude
            });
        });
    });

    describe('B - Boundary Tests', () => {
        it('should handle maximum amplitude audio through pipeline', () => {
            const maxAudio = new Float32Array(1600);
            for (let i = 0; i < maxAudio.length; i++) {
                maxAudio[i] = i % 2 === 0 ? 1 : -1;
            }

            const features = featuresOf(maxAudio);
            const matrix = projectionFactory.create(masterKey, features.length, 32);
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(features));

            expect(result).toHaveLength(32);
            result.forEach(val => expect(Number.isFinite(val)).toBe(true));
        });

        it('should handle very long audio through pipeline', () => {
            const longAudio = new Float32Array(3200); // Reduced from 16000 for performance
            for (let i = 0; i < longAudio.length; i++) {
                longAudio[i] = Math.sin(2 * Math.PI * 440 * i / 16000) * 0.1;
            }

            const features = featuresOf(longAudio);
            const matrix = projectionFactory.create(masterKey, features.length, 10); // Reduced dimension
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(features));

            expect(result).toHaveLength(10);
            expect(features.length).toBeGreaterThan(100); // Many frames (reduced expectation)
            result.forEach(val => expect(Number.isFinite(val)).toBe(true));
        });

        it('should handle extreme projection ratios', () => {
            const audio = new Float32Array(800).fill(0.1);
            const features = featuresOf(audio);

            // Very high compression
            const highCompressionMatrix = projectionFactory.create(masterKey, features.length, 1);
            const highCompressionProjection = new VectorProjection(highCompressionMatrix);
            const highCompressionResult = highCompressionProjection.project(Array.from(features));
            expect(highCompressionResult).toHaveLength(1);

            // Very low compression
            const lowCompressionMatrix = projectionFactory.create(masterKey, features.length, Math.min(features.length, 200));
            const lowCompressionProjection = new VectorProjection(lowCompressionMatrix);
            const lowCompressionResult = lowCompressionProjection.project(Array.from(features));
            expect(lowCompressionResult).toHaveLength(Math.min(features.length, 200));
        });
    });

    describe('I - Interface Tests', () => {
        it('should maintain type consistency across pipeline', () => {
            const audio = new Float32Array(1600).fill(0.1);
            const features = featuresOf(audio);
            const matrix = projectionFactory.create(masterKey, features.length, 32);
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(features));

            expect(audio).toBeInstanceOf(Float32Array);
            expect(features).toBeInstanceOf(Float32Array);
            expect(Array.isArray(matrix)).toBe(true);
            expect(Array.isArray(result)).toBe(true);
            expect(result.every(val => typeof val === 'number')).toBe(true);
        });

        it('should maintain immutability across pipeline', () => {
            const audio = new Float32Array(1600).fill(0.1);
            const originalAudio = new Float32Array(audio);
            const features = featuresOf(audio);
            const originalFeatures = new Float32Array(features);

            const matrix = projectionFactory.create(masterKey, features.length, 32);
            const originalMatrix = structuredClone(matrix);

            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(features));

            // Verify inputs haven't changed
            expect(audio).toEqual(originalAudio);
            expect(features).toEqual(originalFeatures);
            expect(matrix).toEqual(originalMatrix);
        });

        it('should provide deterministic results across pipeline', () => {
            const audio = new Float32Array(1600);
            for (let i = 0; i < audio.length; i++) {
                audio[i] = Math.sin(2 * Math.PI * 440 * i / 16000) * 0.1;
            }

            const firstPass = featuresOf(audio);
            const secondPass = featuresOf(audio);
            expect(firstPass).toEqual(secondPass);

            const matrix = projectionFactory.create(masterKey, firstPass.length, 32);
            const projection = new VectorProjection(matrix);

            const result1 = projection.project(Array.from(firstPass));
            const result2 = projection.project(Array.from(secondPass));
            expect(result1).toEqual(result2);
        });
    });

    describe('E - Exception Tests', () => {
        it('should handle projection dimension mismatch', () => {
            const audio = new Float32Array(1600).fill(0.1);
            const features = featuresOf(audio);

            const wrongDimMatrix = projectionFactory.create(masterKey, features.length + 10, 32);
            const projection = new VectorProjection(wrongDimMatrix);

            expect(() => projection.project(Array.from(features))).toThrow();
        });

        it('should handle extreme pipeline configurations', () => {
            // TODO: Large projection dimensions (1000) cause multiplyScalar errors.
            // This needs investigation into vector/matrix math limits.
            const audio = new Float32Array(1600).fill(0.1);
            const features = featuresOf(audio);

            // Very large projection
            const largeMatrix = projectionFactory.create(masterKey, features.length, 1000);
            const largeProjection = new VectorProjection(largeMatrix);
            expect(() => largeProjection.project(Array.from(features))).not.toThrow();

            // Very small projection
            const smallMatrix = projectionFactory.create(masterKey, features.length, 1);
            const smallProjection = new VectorProjection(smallMatrix);
            expect(() => smallProjection.project(Array.from(features))).not.toThrow();
        });
    });
});
